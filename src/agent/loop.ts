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
  DEFAULT_GUARDRAILS,
  type BillingTier, type CachedSequence, type Gate, type Run, type RunState, type Step, type Task,
} from '../shared/types';
import type { Provider } from '../llm/router';
import { PausedError } from '../llm/router';
import type { AgentAction, ModelResult } from '../llm/schemas';
import type { ModelConfig } from '../shared/types';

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

  private constructor(
    private run: Run,
    private task: Task,
    private deps: LoopDeps,
  ) {
    this.segmentStart = { credits: run.creditsUsed, tokens: run.tokens ?? 0 };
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
    for (const s of rows) {
      if (s.kind === 'instruction') {
        if (s.id != null) this.seenInstructions.add(s.id);
        this.history.push(`You: ${s.note ?? ''}`);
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

    // Tier 1 (§3.1): replay a remembered path for this exact page shape —
    // zero model calls. Anything breaking falls through to tier 2 with the
    // partial path visible in the history. Conversations have no saved path.
    if (run.stepCount === 0 && !this.general) {
      this.startFingerprint = fingerprint(perception.url, perception.roleDepths);
      const replayed = await this.tryReplay(perception);
      if (replayed === 'done') return;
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

      // 1–2. Perceive → prompt (§2.4). Page state goes last (§7.5).
      const result = await this.callModel(perception);
      if (!result) return; // paused — state + checkpoint already written

      const action = result.action;
      this.run.creditsUsed += creditsFor(result.usage, this.deps.model);
      this.run.tokens = (this.run.tokens ?? 0) + result.usage.prompt_tokens + result.usage.completion_tokens;
      this.run.costUsd = (this.run.costUsd ?? 0) + usdFor(result.usage, this.deps.model);
      await this.meterUsage(result);

      if (action.action === 'done') {
        await this.complete(action);
        // An instruction that arrived while the model was answering the
        // previous one: carry on instead of ending the conversation.
        if (this.general && (await this.hasNewInstruction())) {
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
  private async pickUpInstructions(): Promise<void> {
    const fresh = await this.unseenInstructions();
    if (fresh.length === 0) return;
    for (const s of fresh) {
      this.seenInstructions.add(s.id!);
      this.history.push(`You: ${s.note ?? ''}`);
    }
    this.task = { ...this.task, title: fresh[fresh.length - 1]!.note ?? this.task.title };
    this.escalation = new Escalation();
    this.segmentStart = { credits: this.run.creditsUsed, tokens: this.run.tokens ?? 0 };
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
  private async tryReplay(perception: Perception): Promise<'done' | 'failed' | 'none'> {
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

  private async complete(action: Extract<AgentAction, { action: 'done' }>): Promise<void> {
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
      });
      await this.stop('complete');
      return;
    }
    await this.row('system', 'Done', { note: action.outcome });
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
    kind: 'action' | 'failure' | 'info' | 'gate' | 'system' | 'question',
    verb: string,
    extra: { target?: string; ref?: string; note?: string; options?: string[]; tokens?: number } = {},
  ): Promise<void> {
    // Actions, Done and questions already incremented stepCount; failures
    // refer to the upcoming step; info rows carry no number.
    const counted = kind === 'action' || kind === 'system' || kind === 'question';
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

  private async meterUsage(result: ModelResult): Promise<void> {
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
    meter.byokTokens += result.usage.prompt_tokens + result.usage.completion_tokens;
    meter.byokCostUsd += usdFor(result.usage, this.deps.model);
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
