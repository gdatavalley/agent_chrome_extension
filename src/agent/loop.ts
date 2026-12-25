// THE AGENT LOOP (spec §2.2 — it lives in the offscreen document, never the
// service worker). One run = one AgentLoop. Every step is checkpointed to
// IndexedDB before the next begins, so a worker restart resumes rather than
// restarts. UI surfaces never talk to the loop directly — they watch Dexie.
import { db, getSetting } from '../memory/db';
import { fingerprint } from '../memory/fingerprint';
import { belongsTo } from '../memory/paths';
import { cdpExec } from './cdp';
import { perceive, type IndexedElement, type Perception } from './perceive';
import { click, typeText, scroll, navigate, isSubmitControl } from './act';
import { pageMutationProbe, WAIT_RETRY_MS } from './verify';
import { gateFor, readOnlyBlockReason } from './guardrails';
import { Escalation } from './escalation';
import { redactText } from '../llm/redact';
import { creditsFor, usdFor } from '../shared/meter';
import { originAllowed, originKey, displayOrigin } from '../shared/origins';
import { findConflict } from '../shared/concurrency';
import { CREDIT_CAP_NOTE, STEP_LIMIT_PREFIX } from '../shared/run-stats';
import {
  conversationLimit, DEFAULT_GUARDRAILS,
  type BillingTier, type CachedSequence, type Gate, type GuardrailDefaults, type LabelAnswer,
  type PickerDecision, type PickerState, type Recipe, type Run, type RunState, type Step, type Task,
} from '../shared/types';
import type { Provider } from '../llm/router';
import { PausedError } from '../llm/router';
import type { AgentAction, ModelResult } from '../llm/schemas';
import type { LabelInput } from '../llm/prompts';
import type { ModelConfig } from '../shared/types';
import { clearOutline, detectLists, extractRows, outlineItem, revealLast } from '../collect/extract';
import { DEFAULT_COLLECT_LIMITS, RowCollector, type CollectedRow } from '../collect/dedupe';
import { checkHealth } from '../collect/health';
import { alignColumnIds, buildRecipe, columnNames, labelNames, repairRecipe } from '../collect/recipe';
import { automationDatasetId, conversationDatasetId, ensureDataset, knownKeys, saveRows } from '../collect/store';
import { capturePreviews } from '../collect/media';
import { restrictedReminder, restrictedSite } from '../collect/restricted';
import { formatTokens } from '../collect/limit';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const VERBS: Record<string, string> = {
  click: 'Clicked',
  type: 'Typed',
  scroll: 'Scrolled',
  navigate: 'Navigated',
};

export interface LoopDeps {
  provider: Provider;
  model: ModelConfig;
  mode?: BillingTier; // recorded on the run so its cost reads in the right unit
  // Harness/observability hook — fires on every state transition. Production
  // callers leave it undefined; the offscreen host wires dev reporting.
  onStateChange?: (run: Run) => void;
}

export class AgentLoop {
  private escalation = new Escalation();
  private history: string[] = [];
  private replayTrail: Array<{ role: string; name: string }> = [];
  private startFingerprint = '';
  private aborted = false;
  private detached = false;
  private gateWaiters = new Map<string, (approved: boolean) => void>();
  // General conversations: instruction rows already acted on, and where the
  // current instruction's spend started (for its Done row and credit cap).
  private seenInstructions = new Set<number>();
  private segmentStart: { credits: number; tokens: number };
  // Collect data. Automations: the task's toggle. General: the toggle as it
  // was when the instruction being handled was sent.
  private collecting = false;
  private instructionId: number | null = null; // General: the instruction being handled
  private needsRepair = false; // the saved recipe didn't read this page
  private healthReason = '';
  private guardrails: GuardrailDefaults = DEFAULT_GUARDRAILS;

  private constructor(
    private run: Run,
    private task: Task,
    private deps: LoopDeps,
  ) {
    this.segmentStart = { credits: run.creditsUsed, tokens: run.tokens ?? 0 };
    if (run.kind !== 'general') this.collecting = !!task.collect?.enabled;
  }

  // Fresh run or resume from checkpoint (§2.2) — history is rebuilt from the
  // durable step rows so the retry prompt loses nothing. A conversation's
  // first instruction is already a row when its loop starts.
  static async start(run: Run, task: Task, deps: LoopDeps): Promise<AgentLoop> {
    const loop = new AgentLoop(run, task, deps);
    if (run.kind === 'general') await loop.rebuildHistory();
    return loop;
  }

  static async resume(run: Run, task: Task, deps: LoopDeps): Promise<AgentLoop> {
    const loop = new AgentLoop(run, task, deps);
    await loop.rebuildHistory();
    return loop;
  }

  private async rebuildHistory(): Promise<void> {
    if (!this.general) {
      const rows = await db.steps.where('runId').equals(this.run.id).sortBy('n');
      this.history = rows
        .filter((s) => s.kind === 'action')
        .map((s) => `${s.n}. ${s.verb}${s.target ? ` ${s.target}` : ''}${s.note ? ` (${s.note})` : ''}`);
      return;
    }
    // A conversation's history is everything said and done, in order.
    const rows = await db.steps.where('runId').equals(this.run.id).sortBy('id');
    this.history = [];
    let latest: Step | undefined;
    for (const s of rows) {
      if (s.kind === 'instruction') {
        latest = s;
        if (s.id != null) this.seenInstructions.add(s.id);
        this.history.push(`You: ${s.note ?? ''}`);
        this.collecting = !!s.collect;
        this.instructionId = s.id ?? null;
      } else if (s.kind === 'columns') {
        this.history.push('Asked the user to confirm the columns');
      } else if (s.kind === 'info' && s.verb === 'Collected') {
        this.history.push(`Collected: ${s.note ?? ''}`);
      } else if (s.kind === 'action') {
        this.history.push(`${s.n}. ${s.verb}${s.target ? ` ${s.target}` : ''}`);
      } else if (s.kind === 'system' && s.verb === 'Done') {
        this.history.push(`Done: ${s.note ?? ''}`);
      } else if (s.kind === 'question') {
        this.history.push(`Asked: ${s.note ?? ''}`);
      } else if (s.kind === 'failure' && s.verb === 'Blocked') {
        this.history.push(`· Blocked: ${s.note ?? ''}`);
      }
    }
    await this.restoreSegmentStart(latest);
  }

  abort(): void {
    this.aborted = true;
  }

  noteDetached(): void {
    this.detached = true;
    this.aborted = true;
  }

  resolveGate(gateId: string, approved: boolean): void {
    this.gateWaiters.get(gateId)?.(approved);
    this.gateWaiters.delete(gateId);
  }

  async execute(): Promise<void> {
    try {
      await this.main();
    } catch (err) {
      await this.fail(err);
    }
  }

  // ---------------------------------------------------------------- main ---

  private async main(): Promise<void> {
    const { run, task } = this;
    if (run.tabId == null) throw new Error('run has no tab');

    const guardrails = await getSetting('guardrails', DEFAULT_GUARDRAILS);
    this.guardrails = guardrails;
    if (run.state === 'queued' || run.state === 'planning') {
      // What ran this, under which rules — recorded once, at the start, so the
      // run history can explain an old run after Settings change.
      run.model = this.deps.model.model;
      run.effort = this.deps.model.reasoningEffort;
      run.billing = this.deps.mode;
      run.guardrails = {
        allowNewTabs: task.allowNewTabs,
        allowOffOrigin: task.allowOffOrigin,
        allowIframes: task.allowIframes,
        maxCredits: task.maxCredits ?? guardrails.maxCreditsPerRun,
      };
      await this.transition('planning');
      if (!this.general) await this.row('info', 'Reading the page…');
    }

    let perception = await this.perceiveSettled(run.tabId);
    if (run.stepCount === 0 && !this.general) {
      await this.row('info', `Found ${perception.elements.length} things to interact with`, {
        note: `${new URL(task.site).host}\n${task.readOnly ? 'read only' : 'can write'} · max ${task.maxSteps} steps${task.allowNewTabs ? '' : '\nno new tabs'}`,
      });
      await this.rememberPageShape(perception);
    }

    if (this.excluded(perception.url, guardrails.neverSendDomains)) {
      return this.stop('stopped:cap', 'This site is excluded from model content (Settings → Guardrails).');
    }
    if (await this.parkIfOffList(perception.url)) return;

    if (run.stepCount === 0 && !this.general) {
      this.startFingerprint = fingerprint(perception.url, perception.roleDepths);
    }

    // Collect data: act on what the column picker said, read the page with
    // the saved recipe (no model call), or find the list on the start page.
    if (this.collecting || this.general) {
      if ((await this.collectEntry(perception)) === 'stop') return;
    }

    // Tier 1 (§3.1): replay a remembered path for this exact page shape —
    // zero model calls. Anything breaking falls through to tier 2 with the
    // partial path visible in the history. Conversations have no saved path.
    if (run.stepCount === 0 && !this.general) {
      const replayed = await this.tryReplay(perception);
      if (replayed === 'done') return;
      if (replayed === 'replayed') {
        perception = await this.perceiveSettled(run.tabId);
        if ((await this.afterReplay(perception)) === 'stop') return;
      }
    }

    if (run.state !== 'running') await this.transition('running');

    while (true) {
      if (this.detached) return; // SW wrote paused:detached; checkpoint is durable
      if (this.aborted) return this.stop('stopped:user');
      if (this.general) await this.pickUpInstructions();
      if (task.maxSteps > 0 && run.stepCount >= task.maxSteps) {
        return this.stop('stopped:cap', `${STEP_LIMIT_PREFIX}${run.stepCount} steps`);
      }
      // A conversation's credit cap applies per instruction, not to its
      // whole history — otherwise a long conversation would stop for good.
      const creditCap = run.guardrails?.maxCredits;
      if (creditCap != null && run.creditsUsed - this.segmentStart.credits >= creditCap) {
        return this.stop('stopped:cap', CREDIT_CAP_NOTE);
      }

      // A conversation that has used its token limit is archived before it
      // spends more: the step in flight has finished by now.
      if (this.overLimit()) return this.archive();

      // 1–2. Perceive → prompt (§2.4). Page state goes last (§7.5).
      const result = await this.callModel(perception);
      if (!result) return; // paused — state + checkpoint already written

      const action = result.action;
      await this.account(result.usage);

      // Collect data: the items are on this page. In an automation that
      // collects, "done" means the same thing — it has nothing else to do.
      if (action.action === 'collect' || (action.action === 'done' && this.collecting && !this.general)) {
        if (!this.collecting) {
          await this.collectMiss('Collect data is off, so there is nothing to collect into', perception);
        } else {
          const next = this.needsRepair ? await this.repair() : await this.offerPicker(perception);
          if (next === 'stop') return;
        }
        if (await this.maybeHandOff(run)) return;
        perception = await this.perceiveSettled(run.tabId);
        continue;
      }

      if (action.action === 'done') {
        await this.complete(action);
        // An instruction that arrived while the model was answering the
        // previous one: carry on instead of ending the conversation.
        if (this.general && !this.run.archived && (await this.hasNewInstruction())) {
          this.run.endedAt = undefined;
          await this.transition('running');
          continue;
        }
        return;
      }
      if (action.action === 'stuck') return this.stuck(action);
      if (action.action === 'ask') {
        if (!this.general) {
          return this.stuck({
            action: 'stuck',
            reason: action.question,
            tried: [],
            help: 'Answer it in the automation description, then run it again.',
          });
        }
        if (await this.hasNewInstruction()) continue; // the user already said more
        return this.ask(action);
      }

      // 3–4. Resolve the model's index against the CURRENT menu.
      const needsElement = action.action === 'click' || action.action === 'type';
      const el = needsElement ? perception.elements.find((e) => e.index === action.index) : undefined;
      if (needsElement && !el) {
        await this.miss(run, `model picked #${action.index}, not in the current menu`, perception);
        await this.maybeEscalate();
        perception = await this.perceiveSettled(run.tabId);
        if (await this.maybeHandOff(run)) return;
        continue;
      }

      // 5. Guardrails, enforced in code (§5.1, §5.2, §5.3).
      if (action.action === 'navigate') {
        // A conversation asks for an unapproved site instead of refusing it:
        // it parks on the Blocked screen, where the user can grant it.
        if (this.general && originKey(action.url) != null && !originAllowed(action.url, run.origins)) {
          await this.row('failure', 'Blocked', {
            target: action.url,
            note: `${displayOrigin(new URL(action.url).origin)} isn't one of your approved sites yet`,
          });
          return this.parkBlocked(action.url);
        }
        const reason = this.navigationBlockReason(action.url) ?? (await this.siteInUseReason(action.url));
        if (reason) {
          await this.row('failure', 'Blocked', { target: action.url, note: reason });
          this.history.push(`· Blocked: ${reason}`);
          await this.miss(run, reason, perception);
          await this.maybeEscalate();
          if (await this.maybeHandOff(run)) return;
          continue;
        }
      }
      if (run.readOnly) {
        const reason = await readOnlyBlockReason(action, el, (e) =>
          isSubmitControl(run.id, run.tabId!, e),
        );
        if (reason) {
          await this.row('failure', 'Blocked', { note: reason });
          this.history.push(`· Blocked: ${reason}`);
          await this.miss(run, reason, perception);
          await this.maybeEscalate();
          if (await this.maybeHandOff(run)) return;
          continue;
        }
      }
      if (el && (action.action === 'click' || action.action === 'type')) {
        const verdict = gateFor(el);
        if (verdict) {
          const approved = await this.confirmGate(verdict.kind, verdict.irreversible, el, action);
          if (!approved) return this.stop('stopped:user', 'Stopped at a confirm gate.');
        }
      }

      // 5b. Act (§2.4 step 5) with a before/after mutation probe.
      const probeBefore = await pageMutationProbe(run.id, run.tabId);
      await this.dispatch(action, el, perception);
      await sleep(350);

      // 6. Verify (§3.3: post-action verification, then wait-retry).
      let probeAfter = await pageMutationProbe(run.id, run.tabId);
      if (probeAfter === probeBefore) {
        await sleep(WAIT_RETRY_MS);
        probeAfter = await pageMutationProbe(run.id, run.tabId);
        if (probeAfter === probeBefore) {
          await this.row('failure', 'Retried', {
            target: 'after wait',
            note: "nothing changed on the page",
          });
          await this.miss(run, 'action fired, nothing happened', perception);
          await this.maybeEscalate();
          if (await this.maybeHandOff(run)) return;
          continue;
        }
      }

      // 7. Checkpoint (§2.2) — every single step, before the next one.
      this.escalation.noteSuccess();
      run.stepCount += 1;
      const verb = VERBS[action.action] ?? 'Acted';
      const target = el?.name ?? (action.action === 'navigate' ? action.url : action.action === 'scroll' ? action.direction : '');
      this.history.push(`${run.stepCount}. ${verb}${target ? ` ${target}` : ''}`);
      if (el && action.action === 'click') this.replayTrail.push({ role: el.role, name: el.name });
      await this.row('action', verb, {
        target,
        ref: el ? `⟨${el.role} #${el.index}⟩` : undefined,
      });
      await this.checkpoint();
      perception = await this.perceiveSettled(run.tabId);
      // A click can take a conversation somewhere it may not go. Stop before
      // anything from that page reaches the model.
      if (this.excluded(perception.url, guardrails.neverSendDomains)) {
        return this.stop('stopped:cap', 'This site is excluded from model content (Settings → Guardrails).');
      }
      if (await this.parkIfOffList(perception.url)) return;
    }
  }

  // ---------------------------------------------------- general mode ---

  private get general(): boolean {
    return this.run.kind === 'general';
  }

  private excluded(url: string, neverSend: string[]): boolean {
    return neverSend.some((d) => d && url.includes(d));
  }

  // Instruction rows the loop hasn't acted on yet, oldest first.
  private async unseenInstructions(): Promise<Step[]> {
    const rows = await db.steps.where('runId').equals(this.run.id).filter((s) => s.kind === 'instruction').toArray();
    return rows
      .filter((s) => s.id != null && !this.seenInstructions.has(s.id))
      .sort((a, b) => a.id! - b.id!);
  }

  private async hasNewInstruction(): Promise<boolean> {
    return (await this.unseenInstructions()).length > 0;
  }

  // Changing course mid-run: the newest instruction becomes the goal, every
  // new one goes into the history, and the failure record starts over.
  // Where the current instruction's spend starts: as stored on its row, or,
  // the first time the loop sees it, now (and stored for later resumes).
  private async restoreSegmentStart(instruction: Step | undefined): Promise<void> {
    if (!instruction) return;
    if (instruction.segmentStart) {
      this.segmentStart = instruction.segmentStart;
    } else if (instruction.id != null) {
      await db.steps.update(instruction.id, { segmentStart: this.segmentStart });
    }
  }

  private async pickUpInstructions(): Promise<void> {
    const fresh = await this.unseenInstructions();
    if (fresh.length === 0) return;
    for (const s of fresh) {
      this.seenInstructions.add(s.id!);
      this.history.push(`You: ${s.note ?? ''}`);
    }
    const latest = fresh[fresh.length - 1]!;
    this.task = { ...this.task, title: latest.note ?? this.task.title };
    this.collecting = !!latest.collect;
    this.instructionId = latest.id ?? null;
    this.escalation = new Escalation();
    this.segmentStart = { credits: this.run.creditsUsed, tokens: this.run.tokens ?? 0 };
    if (latest.id != null) await db.steps.update(latest.id, { segmentStart: this.segmentStart });
  }

  private async ask(action: Extract<AgentAction, { action: 'ask' }>): Promise<void> {
    this.run.stepCount += 1;
    this.history.push(`Asked: ${action.question}`);
    await this.row('question', 'Asked', { note: action.question, options: action.options });
    await this.pause('paused:input');
  }

  // After a click, the tab may be on a site the conversation isn't allowed —
  // park before doing anything there. Blank pages are fine.
  private async parkIfOffList(url: string): Promise<boolean> {
    if (!this.general || originKey(url) == null) return false;
    if (originAllowed(url, this.run.origins)) return false;
    await this.row('failure', 'Blocked', {
      target: url,
      note: `the page moved to ${displayOrigin(new URL(url).origin)}, which isn't one of your approved sites yet`,
    });
    await this.parkBlocked(url);
    return true;
  }

  // The Blocked screen (UI §9.7) reads `no-access:<pattern>`: Grant access
  // asks Chrome for exactly that, then resumes the conversation.
  private async parkBlocked(url: string): Promise<void> {
    const u = new URL(url);
    this.history.push(`· Blocked: ${u.hostname} needs the user's approval first`);
    this.run.state = 'queued';
    this.run.error = `no-access:${u.protocol}//${u.hostname}/*`;
    await this.checkpoint();
    this.deps.onStateChange?.(this.run);
  }

  // One live run per site (§3.4) applies to where a conversation goes, too.
  private async siteInUseReason(url: string): Promise<string | null> {
    if (!this.general) return null;
    const clash = findConflict([url], await db.runs.toArray(), this.run.id);
    return clash ? `${displayOrigin(clash.origin)} is in use by "${clash.run.taskTitle}" right now` : null;
  }

  // ------------------------------------------------------------ internals ---

  // §3.3: a race condition is fixed by waiting and repeating the identical
  // observation. Without this a run that starts before its tab finishes
  // loading perceives an empty document, hands the model an empty menu, and
  // gets "done" back — reporting success for a page it never saw.
  private async perceiveSettled(tabId: number, attempts = 4): Promise<Perception> {
    let perception = await perceive(this.run.id, tabId);
    // A conversation's tab starts blank on purpose — nothing to wait for.
    const blankOnPurpose = () => this.general && originKey(perception.url) == null;
    for (let i = 0; i < attempts && perception.elements.length === 0 && !blankOnPurpose(); i++) {
      await sleep(WAIT_RETRY_MS);
      perception = await perceive(this.run.id, tabId);
    }
    await this.noteOrigin(perception.url);
    return perception;
  }

  // Where the run actually went (run history), and the one site a general
  // conversation locks against automations (shared/concurrency.ts). Written
  // straight away: the service worker reads activeOrigin for its site checks.
  private async noteOrigin(url: string): Promise<void> {
    if (originKey(url) == null) return; // about:blank, chrome:, file: …
    const origin = new URL(url).origin;
    const visited = this.run.sitesVisited ?? [];
    if (this.run.activeOrigin === origin && visited.includes(origin)) return;
    this.run.activeOrigin = origin;
    if (!visited.includes(origin)) this.run.sitesVisited = [...visited, origin];
    await db.runs.update(this.run.id, {
      activeOrigin: origin,
      sitesVisited: this.run.sitesVisited,
    });
  }

  // §5.2: the allowlist is enforced here, not only stated in the prompt. An
  // automation may go to its own sites, or anywhere when "Navigate off-origin"
  // was on when it started. Non-web schemes are never allowed.
  private navigationBlockReason(url: string): string | null {
    if (originKey(url) == null) return `${url.split(':')[0]}: addresses are never opened`;
    if (originAllowed(url, this.run.origins)) return null;
    if (this.run.guardrails?.allowOffOrigin) return null;
    return `${displayOrigin(new URL(url).origin)} is not one of this automation's sites`;
  }

  private async callModel(perception: Perception): Promise<ModelResult | null> {
    const { run, task } = this;
    try {
      // Tier 3 (§3.1): same element index, plus a screenshot of the page.
      const screenshotBase64 = this.escalation.tier >= 3
        ? await this.captureScreenshot()
        : undefined;
      return await this.deps.provider.call({
        prompt: {
          taskTitle: task.title,
          readOnly: run.readOnly,
          origins: run.origins,
          maxSteps: task.maxSteps,
          general: this.general,
          collect: this.collecting,
          history: this.history,
          failureRecord: this.escalation.failurePrompt(),
          menu: redactText(perception.menu),
          screenshotBase64,
        },
        model: this.deps.model,
      });
    } catch (err) {
      if (err instanceof PausedError) {
        await this.pause(err.kind === 'credits' ? 'paused:credits' : 'paused:auth');
        return null;
      }
      throw err;
    }
  }

  private async captureScreenshot(): Promise<string | undefined> {
    try {
      const { data } = await cdpExec<{ data: string }>(
        this.run.id, this.run.tabId!, 'Page.captureScreenshot',
        { format: 'jpeg', quality: 60 },
      );
      return data;
    } catch {
      return undefined; // a failed capture never blocks the run
    }
  }

  // Tier 1 replay (§4.2–4.3): exact structural fingerprint match, then every
  // cached step is verified against the LIVE menu — expected role AND
  // accessible name — before it executes. One mismatch invalidates and we
  // re-observe at tier 2.
  private async tryReplay(perception: Perception): Promise<'done' | 'replayed' | 'failed' | 'none'> {
    const entry = await db.pageMemory.get(this.startFingerprint);
    if (!entry || entry.ttl < Date.now()) return 'none';
    const seq = entry.successes.find((s) => this.ownsSequence(s));
    if (!seq || seq.steps.length === 0) return 'none';

    const { run } = this;
    const tabId = run.tabId!;
    this.escalation.tier = 1;
    await this.checkpoint();
    await this.row('info', 'Replaying a remembered path', {
      note: `${seq.steps.length} steps from an earlier run`,
    });

    for (const cached of seq.steps) {
      const el = perception.elements.find(
        (e) => e.name === cached.name && e.role === cached.role,
      );
      if (!el) {
        await this.row('failure', 'Remembered path broke', {
          note: `"${cached.name}" is not where it was — re-observing`,
        });
        this.escalation.escalateTo(2);
        return 'failed';
      }
      const probeBefore = await pageMutationProbe(run.id, tabId);
      await click(run.id, tabId, el);
      await sleep(350);
      let probeAfter = await pageMutationProbe(run.id, tabId);
      if (probeAfter === probeBefore) {
        await sleep(WAIT_RETRY_MS);
        probeAfter = await pageMutationProbe(run.id, tabId);
        if (probeAfter === probeBefore) {
          await this.row('failure', 'Remembered path broke', {
            note: `"${cached.name}" did nothing this time — re-observing`,
          });
          this.escalation.escalateTo(2);
          return 'failed';
        }
      }
      run.stepCount += 1;
      this.history.push(`${run.stepCount}. Clicked ${el.name}`);
      await this.row('action', 'Clicked', { target: el.name, ref: `⟨${el.role} #${el.index}⟩` });
      await this.checkpoint();
      perception = await this.perceiveSettled(tabId);
    }

    // Collecting: the path only leads to the list; reading it comes next.
    if (this.collecting) return 'replayed';
    await this.complete({ action: 'done', outcome: seq.outcome, files: seq.files });
    return 'done';
  }

  private async saveSuccesses(action: Extract<AgentAction, { action: 'done' }>): Promise<void> {
    if (this.replayTrail.length === 0 || !this.startFingerprint) return;
    const entry = await db.pageMemory.get(this.startFingerprint);
    if (!entry) return;
    const successes = entry.successes.filter((s) => !this.ownsSequence(s));
    successes.push({
      taskId: this.task.id,
      taskTitle: this.task.title,
      savedAt: Date.now(),
      outcome: action.outcome,
      files: action.files,
      steps: this.replayTrail,
    });
    await db.pageMemory.update(this.startFingerprint, {
      successes,
      updatedAt: Date.now(),
      ttl: Date.now() + 30 * 24 * 3600 * 1000,
    });
  }

  private ownsSequence(s: CachedSequence): boolean {
    return belongsTo(s, this.task);
  }

  private async miss(run: Run, summary: string, _perception: Perception): Promise<void> {
    this.escalation.noteMiss(run.stepCount, summary);
    this.history.push(`· ${summary}`);
    await this.checkpoint();
  }

  private async maybeEscalate(): Promise<void> {
    if (this.escalation.shouldEscalateToScreenshot()) {
      this.escalation.escalateTo(3);
      await this.row('info', 'Escalated to a screenshot', {
        note: 'the element menu was not enough',
      });
    }
  }

  private async maybeHandOff(run: Run): Promise<boolean> {
    if (!this.escalation.shouldHandOff(3)) return false; // tier 3 is the highest built tier
    await this.stuck({
      action: 'stuck',
      reason: "Couldn't make progress after repeated attempts",
      tried: this.escalation.failures.slice(-3).map((f) => f.summary),
      help: 'Show me where to click, or describe it differently.',
    });
    return true;
  }

  private async confirmGate(
    kind: Gate['kind'],
    irreversible: boolean,
    el: IndexedElement,
    action: AgentAction,
  ): Promise<boolean> {
    const gate: Gate = {
      id: crypto.randomUUID(),
      runId: this.run.id,
      stepN: this.run.stepCount + 1,
      kind,
      detail: detailFor(kind, el),
      ref: `⟨${el.role} #${el.index}⟩ ${el.name}`,
      irreversible,
      approveLabel: approveLabelFor(kind, action),
      stopLabel: 'Stop here',
      status: 'pending',
      createdAt: Date.now(),
    };
    await db.gates.put(gate);
    await this.row('gate', 'Needs your approval', { ref: gate.ref, note: gate.detail });
    await this.transition('paused:gate');
    return new Promise<boolean>((resolve) => {
      this.gateWaiters.set(gate.id, async (approved) => {
        await db.gates.update(gate.id, { status: approved ? 'approved' : 'stopped', resolvedAt: Date.now() });
        if (approved) await this.transition('running');
        resolve(approved);
      });
    });
  }

  private async dispatch(
    action: AgentAction,
    el: IndexedElement | undefined,
    _perception: Perception,
  ): Promise<void> {
    const { run } = this;
    const tabId = run.tabId!;
    switch (action.action) {
      case 'click': return click(run.id, tabId, el!);
      case 'type': return typeText(run.id, tabId, el!, action.text);
      case 'scroll': return scroll(run.id, tabId, action.direction);
      case 'navigate': return navigate(run.id, tabId, action.url);
      default: return;
    }
  }

  private async complete(
    action: Extract<AgentAction, { action: 'done' }>,
    extra: { datasetId?: string } = {},
  ): Promise<void> {
    this.run.stepCount += 1;
    this.run.outcome = action.outcome;
    this.run.files = action.files;
    if (this.general) {
      // A conversation's Done answers one instruction; it records what that
      // instruction cost, and the conversation can carry on afterwards.
      this.history.push(`Done: ${action.outcome}`);
      await this.row('system', 'Done', {
        note: action.outcome,
        tokens: (this.run.tokens ?? 0) - this.segmentStart.tokens,
        datasetId: extra.datasetId,
      });
      if (this.overLimit()) return this.archive();
      await this.stop('complete');
      return;
    }
    await this.row('system', 'Done', { note: action.outcome, datasetId: extra.datasetId });
    await this.saveSuccesses(action);
    await this.stop('complete');
    await this.updateMeterOnComplete();
  }

  private async stuck(action: Extract<AgentAction, { action: 'stuck' }>): Promise<void> {
    await this.row('failure', "Couldn't make progress", { note: action.reason });
    await db.audit.add({
      ts: Date.now(), runId: this.run.id, taskId: this.task.id,
      type: 'stuck', summary: action.reason,
      meta: { tried: action.tried, help: action.help },
    });
    await this.stop('stopped:stuck', action.reason);
  }

  private async stop(state: RunState, note?: string): Promise<void> {
    this.run.state = state;
    this.run.endedAt = Date.now();
    if (note) this.run.error = note;
    await this.checkpoint();
    this.deps.onStateChange?.(this.run);
    await db.audit.add({
      ts: Date.now(), runId: this.run.id, taskId: this.task.id,
      type: 'run:end', summary: `${state}${note ? ` — ${note}` : ''}`,
      meta: { steps: this.run.stepCount, credits: this.run.creditsUsed },
    });
  }

  private async pause(state: RunState): Promise<void> {
    this.run.state = state;
    await this.checkpoint();
    this.deps.onStateChange?.(this.run);
  }

  private async fail(err: unknown): Promise<void> {
    const message = err instanceof Error ? err.message : String(err);
    await this.row('failure', 'Stopped', { note: message }).catch(() => {});
    await this.stop('stopped:cap', message).catch(() => {});
  }

  private async transition(state: RunState): Promise<void> {
    this.run.state = state;
    await this.checkpoint();
    this.deps.onStateChange?.(this.run);
  }

  private async checkpoint(): Promise<void> {
    this.run.tier = this.escalation.tier;
    this.run.lastActivityAt = Date.now();
    await db.runs.put({ ...this.run });
  }

  private async row(
    kind: 'action' | 'failure' | 'info' | 'gate' | 'system' | 'question' | 'columns',
    verb: string,
    extra: {
      target?: string; ref?: string; note?: string; options?: string[]; tokens?: number;
      picker?: PickerState; datasetId?: string;
    } = {},
  ): Promise<void> {
    // Actions, Done, questions and column pickers already incremented
    // stepCount; failures refer to the upcoming step; info rows carry no
    // number, and neither does Archived, which isn't a step.
    const counted = (kind === 'action' || kind === 'system' || kind === 'question' || kind === 'columns') &&
      !(kind === 'system' && verb === 'Archived');
    const n = counted ? this.run.stepCount : kind === 'failure' ? this.run.stepCount + 1 : 0;
    await db.steps.add({
      runId: this.run.id,
      n,
      ts: Date.now(),
      tier: this.escalation.tier,
      kind,
      verb,
      target: extra.target,
      ref: extra.ref,
      note: extra.note,
      options: extra.options,
      tokens: extra.tokens,
      picker: extra.picker,
      datasetId: extra.datasetId,
    });
    this.run.lastActivityAt = Date.now();
    await db.runs.update(this.run.id, {
      stepCount: this.run.stepCount,
      creditsUsed: this.run.creditsUsed,
      tokens: this.run.tokens,
      costUsd: this.run.costUsd,
      lastActivityAt: this.run.lastActivityAt,
    });
  }

  // ---------------------------------------------------------- collect data ---

  // Where a run that collects starts. 'stop' when it has finished or paused.
  private async collectEntry(perception: Perception): Promise<'stop' | 'drive'> {
    const pending = await this.pendingPicker();
    if (pending) {
      const decision = pending.picker!.decision;
      if (decision) return this.onPickerDecision(pending, decision);
      // Resumed with no answer to the picker: a newer instruction replaces it.
      if (this.general) {
        await this.markHandled(pending);
        await clearOutline(this.run.id, this.run.tabId!).catch(() => false);
        return 'drive';
      }
      await this.pause('paused:input');
      return 'stop';
    }
    if (this.general || this.run.stepCount > 0) return 'drive';
    if (!this.collecting) return 'drive';

    const recipe = this.task.collect?.recipe;
    if (recipe && !this.run.setup) {
      if ((await this.collectWithRecipe(recipe)) === 'done') return 'stop';
      this.needsRepair = true;
      await this.row('info', 'The page looks different', { note: this.healthReason });
      this.history.push(`· The saved columns don't read this page: ${this.healthReason}`);
      return 'drive';
    }
    // Setting up: the start page may already show the items.
    return this.offerPicker(perception, { quiet: true });
  }

  private async afterReplay(perception: Perception): Promise<'stop' | 'drive'> {
    const recipe = this.task.collect?.recipe;
    if (recipe && !this.run.setup) {
      if ((await this.collectWithRecipe(recipe)) === 'done') return 'stop';
      this.needsRepair = true;
      return 'drive';
    }
    return this.offerPicker(perception, { quiet: true });
  }

  private async pendingPicker(): Promise<Step | undefined> {
    const rows = await db.steps.where('runId').equals(this.run.id).filter((s) => s.kind === 'columns').toArray();
    const last = rows.sort((a, b) => a.id! - b.id!).pop();
    return last?.picker && !last.picker.handled ? last : undefined;
  }

  private async markHandled(step: Step): Promise<void> {
    if (step.id == null || !step.picker) return;
    await db.steps.update(step.id, { picker: { ...step.picker, handled: true } });
  }

  // Find the lists on this page, have the model name their fields (one call),
  // and show the column picker. 'drive' when there's nothing to pick here.
  private async offerPicker(perception: Perception, opts: { quiet?: boolean } = {}): Promise<'stop' | 'drive'> {
    const det = await detectLists(this.run.id, this.run.tabId!).catch(() => null);
    if (!det || det.candidates.length === 0) {
      if (!opts.quiet) await this.collectMiss('There is no list of repeating items on this page', perception);
      return 'drive';
    }
    if (this.overLimit()) {
      await this.archive();
      return 'stop';
    }
    const labels = await this.callLabel({ taskTitle: this.task.title, candidates: det.candidates });
    if (!labels) return 'stop';
    const index = labels.list - 1;
    if (index < 0 || !det.candidates[index]) {
      if (opts.quiet) this.history.push('· The start page has no list that fits the task');
      else await this.collectMiss('None of the lists on this page fits the task', perception);
      return 'drive';
    }
    const site = restrictedSite(det.url);
    await this.showPicker({
      candidates: det.candidates, index, labels, passed: [], pageUrl: det.url,
      ...(site ? { reminder: restrictedReminder(site) } : {}),
    });
    return 'stop';
  }

  private async showPicker(state: PickerState): Promise<void> {
    const cand = state.candidates[state.index]!;
    this.run.stepCount += 1;
    await this.row('columns', 'Choose the columns', { picker: state, note: `${cand.count} items on this page` });
    await outlineItem(this.run.id, this.run.tabId!, cand.itemSelector, 0).catch(() => false);
    this.history.push(`${this.run.stepCount}. Found ${cand.count} items; asked the user to confirm the columns`);
    await this.pause('paused:input');
  }

  private async onPickerDecision(step: Step, d: PickerDecision): Promise<'stop' | 'drive'> {
    if (d.kind === 'confirm') {
      await this.confirmColumns(step, d);
      return 'stop';
    }
    if (d.kind === 'next' || d.kind === 'hint') {
      await this.relabel(step, d);
      return 'stop';
    }
    // Cancel
    await this.markHandled(step);
    await clearOutline(this.run.id, this.run.tabId!).catch(() => false);
    if (this.general) {
      await this.complete({ action: 'done', outcome: 'Nothing saved.' });
      return 'stop';
    }
    await this.stop('stopped:user', 'Column setup cancelled');
    return 'stop';
  }

  private async confirmColumns(step: Step, d: Extract<PickerDecision, { kind: 'confirm' }>): Promise<void> {
    const p = step.picker!;
    await this.markHandled(step);
    await clearOutline(this.run.id, this.run.tabId!).catch(() => false);
    const cand = p.candidates[p.index]!;
    let recipe = buildRecipe(cand, d.columns, d.key ?? p.labels?.key, p.pageUrl, labelNames(p.labels));
    if (!this.general) {
      // Saved the moment they're confirmed: Compose enables Save on this.
      const old = this.task.collect?.recipe;
      if (old) recipe = alignColumnIds(old, recipe);
      const { attention: _cleared, ...rest } = this.task.collect ?? {
        enabled: true, datasetId: automationDatasetId(this.task.id), maxNewPerRun: DEFAULT_COLLECT_LIMITS.maxNew,
      };
      const collect = {
        ...rest, enabled: true, recipe, confirmedAt: Date.now(),
        ...(d.maxNew ? { maxNewPerRun: d.maxNew } : {}),
      };
      await db.tasks.update(this.task.id, { collect });
      this.task = { ...this.task, collect };
    }
    const res = await this.collectRows(recipe, this.datasetId(), d.maxNew);
    if (!res) {
      await this.stuck({
        action: 'stuck',
        reason: `The list wasn't on the page any more. ${this.healthReason}`,
        tried: ['Read the page with the confirmed columns'],
        help: 'Open the page with the list and run it again.',
      });
      return;
    }
    await this.finishCollect(recipe, res, true);
  }

  // "Try the next match" and "Add a column": one more label call, then the
  // picker again.
  private async relabel(step: Step, d: Extract<PickerDecision, { kind: 'next' | 'hint' }>): Promise<void> {
    const p = step.picker!;
    await this.markHandled(step);
    if (this.overLimit()) return this.archive();
    const fresh = { ...p, decision: undefined, handled: undefined, note: undefined };
    if (d.kind === 'next') {
      const passed = [...new Set([...p.passed, p.index])];
      const labels = await this.callLabel({
        taskTitle: this.task.title, candidates: p.candidates, passed: passed.map((i) => i + 1),
      });
      if (!labels) return;
      const index = labels.list - 1;
      if (index < 0 || !p.candidates[index] || passed.includes(index)) {
        return this.showPicker({ ...fresh, note: 'No other list on this page fits the task.' });
      }
      return this.showPicker({ ...fresh, index, labels, passed });
    }
    const cand = p.candidates[p.index]!;
    const labels = await this.callLabel({ taskTitle: this.task.title, candidates: [cand], hint: d.hint });
    if (!labels) return;
    if (labels.list !== 1) {
      return this.showPicker({ ...fresh, hint: d.hint, note: "Couldn't find that column in this list." });
    }
    return this.showPicker({ ...fresh, hint: d.hint, labels: { ...labels, list: p.index + 1 } });
  }

  // The saved recipe changed meaning (a redesign): find the same columns on
  // the page again with one label call. One try, then Needs attention.
  private async repair(): Promise<'stop' | 'drive'> {
    const old = this.task.collect?.recipe;
    this.needsRepair = false;
    if (!old) return 'drive';
    const det = await detectLists(this.run.id, this.run.tabId!).catch(() => null);
    if (!det || det.candidates.length === 0) return this.needsAttention('No list of items was found on the page.');
    const labels = await this.callLabel({ taskTitle: this.task.title, candidates: det.candidates, columns: columnNames(old) });
    if (!labels) return 'stop';
    const cand = det.candidates[labels.list - 1];
    const fixed = cand ? repairRecipe(old, cand, labels, det.url) : null;
    if (!fixed) return this.needsAttention("The page changed, and the columns couldn't be found again.");
    const res = await this.collectRows(fixed, this.datasetId());
    if (!res) return this.needsAttention(`The page changed. ${this.healthReason}`);
    const collect = { ...this.task.collect!, recipe: fixed };
    await db.tasks.update(this.task.id, { collect });
    this.task = { ...this.task, collect };
    await this.row('info', 'Found the columns again', { note: 'the page had changed' });
    await this.finishCollect(fixed, res, false);
    return 'stop';
  }

  private async needsAttention(reason: string): Promise<'stop'> {
    if (!this.general && this.task.collect) {
      const collect = { ...this.task.collect, attention: { reason, at: Date.now() } };
      await db.tasks.update(this.task.id, { collect });
      this.task = { ...this.task, collect };
    }
    await this.stuck({
      action: 'stuck',
      reason,
      tried: ['Read the page with the saved columns', 'Looked for the same columns again'],
      help: 'Run it yourself and confirm the columns again.',
    });
    return 'stop';
  }

  private datasetId(): string {
    if (this.general) return conversationDatasetId(this.run.id, this.instructionId ?? 0);
    return this.task.collect?.datasetId ?? automationDatasetId(this.task.id);
  }

  private async collectWithRecipe(recipe: Recipe): Promise<'done' | 'unhealthy'> {
    const res = await this.collectRows(recipe, this.datasetId());
    if (!res) return 'unhealthy';
    await this.finishCollect(recipe, res, false);
    return 'done';
  }

  // Read the page with a recipe, scrolling until the stop rule says enough.
  // Code only: no model call. Null when the first read fails the health check.
  private async collectRows(recipe: Recipe, datasetId: string, cap?: number): Promise<{ found: number; rows: CollectedRow[] } | null> {
    const { run } = this;
    const tabId = run.tabId!;
    const known = await knownKeys(datasetId);
    const maxNew = cap ?? this.task.collect?.maxNewPerRun ?? DEFAULT_COLLECT_LIMITS.maxNew;
    const collector = new RowCollector(known, recipe.keyField, { ...DEFAULT_COLLECT_LIMITS, maxNew });
    let first = true;
    while (!collector.stopped && !this.aborted) {
      const page = await extractRows(run.id, tabId, recipe);
      if (first) {
        const health = checkHealth(recipe, page.rows);
        if (!health.ok) {
          this.healthReason = health.reason;
          return null;
        }
        first = false;
      }
      collector.add(page.rows);
      if (collector.stopped) break;
      // Jump to the last item, then a real wheel event too: some feeds only
      // load more on one or the other.
      await revealLast(run.id, tabId, recipe.itemSelector).catch(() => 0);
      await scroll(run.id, tabId, 'down');
      await sleep(900);
    }
    return { found: collector.found, rows: collector.rows() };
  }

  private async finishCollect(recipe: Recipe, res: { found: number; rows: CollectedRow[] }, setup: boolean): Promise<void> {
    const id = this.datasetId();
    await ensureDataset(id, {
      taskId: this.general ? '' : this.task.id, runId: this.run.id, title: this.task.title,
    }, recipe);
    await saveRows(id, this.run.id, res.rows);
    await capturePreviews(this.run.id, this.run.tabId!, id, recipe, res.rows).catch(() => 0);
    const fresh = res.rows.length;
    this.run.collected = { found: res.found, new: fresh, datasetId: id };
    await this.row('info', 'Collected', { note: `${res.found} found · ${fresh} new`, datasetId: id });
    if (!this.general && this.task.collect?.attention) {
      const { attention: _cleared, ...collect } = this.task.collect;
      await db.tasks.update(this.task.id, { collect });
      this.task = { ...this.task, collect };
    }
    const rows = (n: number, adj = '') => `${n} ${adj}${n === 1 ? 'row' : 'rows'}`;
    const outcome = setup
      ? (fresh > 0 ? `Saved ${rows(fresh)}.` : 'Found the list, but there was nothing to save yet.')
      : (fresh > 0 ? `Saved ${rows(fresh, 'new ')}.` : 'Nothing new since the last run.');
    await this.complete({ action: 'done', outcome }, { datasetId: id });
  }

  private async collectMiss(summary: string, perception: Perception): Promise<void> {
    await this.row('failure', 'Not here', { note: summary });
    await this.miss(this.run, summary, perception);
    await this.maybeEscalate();
  }

  private async callLabel(input: LabelInput): Promise<LabelAnswer | null> {
    try {
      const r = await this.deps.provider.label({ label: input, model: this.deps.model });
      await this.account(r.usage);
      await this.checkpoint();
      return { list: r.label.list, fields: r.label.fields, key: r.label.key ?? null };
    } catch (err) {
      if (err instanceof PausedError) {
        await this.pause(err.kind === 'credits' ? 'paused:credits' : 'paused:auth');
        return null;
      }
      throw err;
    }
  }

  // ------------------------------------------------- conversation limit ---

  private overLimit(): boolean {
    return this.general && (this.run.tokens ?? 0) >= conversationLimit(this.guardrails);
  }

  private async archive(): Promise<void> {
    this.run.archived = true;
    await this.row('system', 'Archived', {
      note: `Reached the ${formatTokens(conversationLimit(this.guardrails))}-token limit. The last step finished first, so nothing was cut off halfway.`,
    });
    await this.stop('complete');
  }

  private async account(usage: ModelResult['usage']): Promise<void> {
    this.run.creditsUsed += creditsFor(usage, this.deps.model);
    this.run.tokens = (this.run.tokens ?? 0) + usage.prompt_tokens + usage.completion_tokens;
    this.run.costUsd = (this.run.costUsd ?? 0) + usdFor(usage, this.deps.model);
    await this.meterUsage(usage);
  }

  private async rememberPageShape(perception: Perception): Promise<void> {
    const fp = fingerprint(perception.url, perception.roleDepths);
    const existing = await db.pageMemory.get(fp);
    await db.pageMemory.put({
      fingerprint: fp,
      origin: new URL(perception.url || this.task.site).origin,
      url: perception.url,
      actions: existing?.actions ?? {},
      successes: existing?.successes ?? [],
      failures: existing?.failures ?? [],
      updatedAt: Date.now(),
      ttl: Date.now() + 30 * 24 * 3600 * 1000,
    });
  }

  private async meterUsage(usage: ModelResult['usage']): Promise<void> {
    // BYOK meter (UI §5: tokens + dollars, no bar). Hosted credits are
    // debited server-side; the run row already carries creditsUsed.
    if (this.deps.provider.id === 'hosted') return;
    const meter = (await db.meter.get('local')) ?? {
      id: 'local' as const, ewmaCredits: 0, completedRuns: 0,
      byokTokens: 0, byokCostUsd: 0, monthBucket: monthBucket(),
    };
    if (meter.monthBucket !== monthBucket()) {
      meter.byokTokens = 0;
      meter.byokCostUsd = 0;
      meter.monthBucket = monthBucket();
    }
    meter.byokTokens += usage.prompt_tokens + usage.completion_tokens;
    meter.byokCostUsd += usdFor(usage, this.deps.model);
    await db.meter.put(meter);
  }

  private async updateMeterOnComplete(): Promise<void> {
    // Rolling average from completed runs only (UI §5.1): EWMA α≈0.2.
    const meter = (await db.meter.get('local')) ?? {
      id: 'local' as const, ewmaCredits: 0, completedRuns: 0,
      byokTokens: 0, byokCostUsd: 0, monthBucket: monthBucket(),
    };
    const α = 0.2;
    meter.ewmaCredits = meter.completedRuns === 0
      ? this.run.creditsUsed
      : α * this.run.creditsUsed + (1 - α) * meter.ewmaCredits;
    meter.completedRuns += 1;
    await db.meter.put(meter);
    await db.tasks.update(this.task.id, { lastRunAt: Date.now() });
  }
}

function monthBucket(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function detailFor(kind: Gate['kind'], el: IndexedElement): string {
  switch (kind) {
    case 'payment': return `This will activate a payment control: ${el.name}`;
    case 'delete': return `This will delete or remove something: ${el.name}`;
    case 'send': return `This will send, post or submit: ${el.name}`;
    case 'upload': return `This will upload a file: ${el.name}`;
    case 'file-overwrite': return `This will replace something that already exists: ${el.name}`;
    case 'never-touch': return `This element matches a never-touch pattern: ${el.name}`;
    default: return `This will activate: ${el.name}`;
  }
}

function approveLabelFor(kind: Gate['kind'], action: AgentAction): string {
  const verb = action.action === 'type' ? 'Type it' : 'Do it';
  switch (kind) {
    case 'payment': return 'Pay';
    case 'delete': return 'Delete it';
    case 'send': return 'Send it';
    case 'upload': return 'Upload it';
    case 'file-overwrite': return 'Replace them';
    default: return verb;
  }
}
