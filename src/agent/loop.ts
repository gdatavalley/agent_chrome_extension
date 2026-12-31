// THE AGENT LOOP (spec §2.2 — it lives in the offscreen document, never the
// service worker). One run = one AgentLoop. Every step is checkpointed to
// IndexedDB before the next begins, so a worker restart resumes rather than
// restarts. UI surfaces never talk to the loop directly — they watch Dexie.
import { db, getSetting } from '../memory/db';
import { fingerprint } from '../memory/fingerprint';
import { belongsTo } from '../memory/paths';
import { cdpExec } from './cdp';
import { perceive, type IndexedElement, type Perception } from './perceive';
import { click, typeText, scroll, navigate, isSubmitControl, currentName, otherControlAt } from './act';
import { oneLine, quoted } from './page-text';
import { takePicture } from './picture';
import { evaluate, pageMutationProbe, WAIT_RETRY_MS } from './verify';
import { carriesPageWords, gateFor, readOnlyBlockReason } from './guardrails';
import { Escalation } from './escalation';
import { redactKeys, redactMsgKeys, redactText } from '../llm/redact';
import { creditsFor, usdFor } from '../shared/meter';
import { UserError } from '../shared/messages';
import { originAllowed, onAutomationSite, originKey, displayOrigin, isKeySite, offLimits, type OffLimits } from '../shared/origins';
import { findConflict } from '../shared/concurrency';
import { CREDIT_CAP_NOTE, STEP_LIMIT_PREFIX } from '../shared/run-stats';
import {
  conversationLimit, DEFAULT_GUARDRAILS, picturesOn,
  type BillingTier, type CachedSequence, type Gate, type GuardrailDefaults, type LabelAnswer,
  type PickerDecision, type PickerState, type Recipe, type Run, type RunState, type Step, type Task,
} from '../shared/types';
import { UnusableAnswer, type Provider } from '../llm/router';
import { PausedError, pausedAs } from '../llm/paused';
import type { AgentAction, ModelResult } from '../llm/schemas';
import type { LabelInput } from '../llm/prompts';
import type { ModelConfig, ProviderId } from '../shared/types';
import { clearOutline, detectLists, extractRows, outlineItem, revealLast } from '../collect/extract';
import { DEFAULT_COLLECT_LIMITS, RowCollector, type CollectedRow } from '../collect/dedupe';
import { checkHealth } from '../collect/health';
import { alignColumnIds, buildRecipe, columnNames, labelNames, repairRecipe } from '../collect/recipe';
import { automationDatasetId, conversationDatasetId, ensureDataset, knownKeys, saveRows } from '../collect/store';
import { capturePreviews } from '../collect/media';
import { restrictedReminder, restrictedSite } from '../collect/restricted';
import { formatTokens } from '../collect/limit';
import { inEnglish, LANGUAGE_IN_ENGLISH, msg, plural, resolveLanguage, type Key, type Lang, type Msg, type Params } from '../i18n/core';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One line per step, for the model. What was typed is in it: the menu names a
// field but not its contents, so without the text the model can't tell that
// the field is filled, and types the same thing again. `name` is the page's
// own word for the element: one line, in quotes, like in the menu.
export function historyLine(n: number, action: AgentAction, verb: string, target: string, name?: string): string {
  const on = name == null ? oneLine(target) : quoted(redactText(name), 120);
  if (action.action === 'type') return `${n}. ${verb} ${quoted(redactText(action.text), 2000)} in ${on}`;
  return `${n}. ${verb}${on ? ` ${on}` : ''}`;
}

// The same from a stored step. A row with a ref names something on the page.
function storedLine(s: Step): string {
  const on = !s.target ? '' : s.ref ? quoted(redactText(s.target), 120) : oneLine(s.target);
  return `${s.n}. ${rebuiltVerb(s.verb)}${on ? ` ${on}` : ''}${s.note ? ` (${oneLine(s.note)})` : ''}`;
}

// What was typed is never stored, so a history read back from the steps says
// that the field is filled, not with what.
const rebuiltVerb = (verb: string) => (verb === 'Typed' ? 'Filled in' : verb);

// The run's tab is on a page no run may use (shared/origins.ts).
function offLimitsStop(off: OffLimits): Msg {
  return off.kind === 'key-site' ? msg('stop.keySite', { site: off.site }) : msg('stop.browserPage');
}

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
  providerId?: ProviderId; // own key: whose key, shown in the run's details
  // Harness/observability hook — fires on every state transition. Production
  // callers leave it undefined; the offscreen host wires dev reporting.
  onStateChange?: (run: Run) => void;
}

export class AgentLoop {
  private escalation = new Escalation();
  private history: string[] = [];
  private replayTrail: Array<{ role: string; name: string }> = [];
  private replayable = true; // only clicks are remembered: a run that typed can't be replayed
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
  private healthMsg: Msg | undefined;
  private lang: Lang = 'en'; // the language the agent answers in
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

  // The history goes into the prompt outside the page's own block, and a line
  // that starts with "You:" is the user speaking. Everything else, the model's
  // own words included, is one line that can't become two.
  private remember(line: string): void {
    this.history.push(oneLine(line));
  }

  private async rebuildHistory(): Promise<void> {
    if (!this.general) {
      const rows = await db.steps.where('runId').equals(this.run.id).sortBy('n');
      this.history = rows
        .filter((s) => s.kind === 'action')
        .map(storedLine);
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
        this.remember(`Collected: ${s.note ?? ''}`);
      } else if (s.kind === 'action') {
        this.remember(storedLine(s));
      } else if (s.kind === 'system' && s.verb === 'Done') {
        this.remember(`Done: ${s.note ?? ''}`);
      } else if (s.kind === 'question') {
        this.remember(`Asked: ${s.note ?? ''}`);
      } else if (s.kind === 'failure' && s.verb === 'Blocked') {
        this.remember(`· Blocked: ${s.note ?? ''}`);
      }
    }
    await this.restoreSegmentStart(latest);
  }

  abort(): void {
    this.aborted = true;
    // Stopped while it asks: the question goes with it. Left open, a yes
    // given later would still act.
    for (const gateId of [...this.gateWaiters.keys()]) this.resolveGate(gateId, false);
  }

  noteDetached(): void {
    this.detached = true;
    this.abort();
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
    this.lang = resolveLanguage(await getSetting<unknown>('ui.language', null));
    run.lang = this.lang;
    if (run.state === 'queued' || run.state === 'planning') {
      // What ran this, under which rules — recorded once, at the start, so the
      // run history can explain an old run after Settings change.
      run.model = this.deps.model.model;
      run.effort = this.deps.model.reasoningEffort;
      run.billing = this.deps.mode;
      if (this.deps.mode === 'byok' && this.deps.providerId) run.provider = this.deps.providerId;
      run.guardrails = {
        allowNewTabs: task.allowNewTabs,
        allowOffOrigin: task.allowOffOrigin,
        allowIframes: task.allowIframes,
        maxCredits: task.maxCredits ?? guardrails.maxCreditsPerRun,
      };
      await this.transition('planning');
      if (!this.general) await this.row('info', 'Reading the page…');
    }

    let perception = await this.look();
    if (!perception) return;
    if (run.stepCount === 0 && !this.general) {
      const found = plural('log.found', perception.elements.length);
      // The agent stays in its own tab: "New tabs" is hidden until it is
      // enforced, so a stored "on" from before changes nothing here either.
      const startKey: Key = task.readOnly ? 'log.startReadOnlyNoTabs' : 'log.startCanWriteNoTabs';
      await this.row('info', inEnglish(found), {
        verbMsg: found,
        ...say(startKey, { host: new URL(task.site).host, max: task.maxSteps }),
      });
      await this.rememberPageShape(perception);
    }

    if (run.stepCount === 0 && !this.general) {
      this.startFingerprint = fingerprint(perception.url, perception.roleDepths);
    }

    // Collect data: act on what the column picker said, read the page with
    // the saved recipe (no model call), or find the list on the start page.
    if (this.collecting || this.general) {
      if ((await this.collectEntry(perception)) === 'stop') return;
    }

    // Tier 1 (§3.1): replay a remembered path for this exact page shape. No
    // model call on the way, and one at the end for the result. Anything
    // breaking falls through to tier 2 with the partial path visible in the
    // history. Conversations have no saved path.
    if (run.stepCount === 0 && !this.general) {
      const replayed = await this.tryReplay(perception);
      if (replayed === 'done' || replayed === 'stopped') return;
      if (replayed === 'replayed') {
        perception = await this.look();
        if (!perception || (await this.afterReplay(perception)) === 'stop') return;
      }
      if (replayed === 'failed') perception = null; // the path moved the page on
    }

    if (this.detached) return; // before the state below replaces paused:detached
    if (run.state !== 'running') await this.transition('running');

    while (true) {
      if (this.detached) return; // SW wrote paused:detached; checkpoint is durable
      if (this.aborted) return this.stop('stopped:user');
      if (this.general) await this.pickUpInstructions();
      if (task.maxSteps > 0 && run.stepCount >= task.maxSteps) {
        return this.stopWith('stopped:cap', msg('stop.stepLimit', { n: run.stepCount }));
      }
      // A conversation's credit cap applies per instruction, not to its
      // whole history — otherwise a long conversation would stop for good.
      const creditCap = run.guardrails?.maxCredits;
      if (creditCap != null && run.creditsUsed - this.segmentStart.credits >= creditCap) {
        return this.stopWith('stopped:cap', msg('stop.creditCap'));
      }

      // A conversation that has used its token limit is archived before it
      // spends more: the step in flight has finished by now.
      if (this.overLimit()) return this.archive();

      // 1–2. Perceive → prompt (§2.4). Page state goes last (§7.5). Looked at
      // afresh every step: the page may have gone somewhere by itself.
      const seen: Perception | null = perception ?? await this.look();
      perception = null;
      if (!seen) return;
      const result = await this.callModel(seen);
      if (!result) return; // paused — state + checkpoint already written

      const action = result.action;
      await this.account(result.usage);
      if (this.aborted) continue; // stopped while the model was answering

      // Collect data: the items are on this page. In an automation that
      // collects, "done" means the same thing — it has nothing else to do.
      if (action.action === 'collect' || (action.action === 'done' && this.collecting && !this.general)) {
        if (!this.collecting) {
          await this.collectMiss(msg('log.collectOff'));
        } else {
          const next = this.needsRepair ? await this.repair() : await this.offerPicker(seen);
          if (next === 'stop') return;
        }
        if (await this.maybeHandOff(run)) return;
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
      const el = needsElement ? seen.elements.find((e) => e.index === action.index) : undefined;
      if (needsElement && !el) {
        await this.miss(run, `model picked #${action.index}, not in the current menu`);
        await this.maybeEscalate();
        if (await this.maybeHandOff(run)) return;
        continue;
      }

      // The tab can move while the model answers (the user, a redirect): look
      // where it is now, right before acting there.
      const here = await evaluate<string>(run.id, run.tabId, 'location.href').catch(() => undefined);
      const off = here ? offLimits(here) : null;
      if (off) throw new UserError(offLimitsStop(off));
      if (here && originKey(here) !== originKey(seen.url)) {
        await this.miss(run, 'the page moved to another site before the action');
        await this.maybeEscalate();
        if (await this.maybeHandOff(run)) return;
        continue;
      }

      // 5. Guardrails, enforced in code (§5.1, §5.2, §5.3).
      if (action.action === 'navigate') {
        // A conversation asks for an unapproved site instead of refusing it:
        // it parks on the Blocked screen, where the user can grant it. Key
        // sites are refused outright, below: no grant makes them usable.
        if (this.general && originKey(action.url) != null && !isKeySite(action.url)
          && !originAllowed(action.url, run.origins)) {
          await this.row('failure', 'Blocked', {
            target: action.url,
            ...say('log.notApproved', { site: displayOrigin(new URL(action.url).origin) }),
          });
          return this.parkBlocked(action.url);
        }
        const blocked = this.navigationBlockReason(action.url) ?? (await this.siteInUseReason(action.url));
        if (blocked) {
          const reason = inEnglish(blocked);
          await this.row('failure', 'Blocked', { target: action.url, note: reason, noteMsg: blocked });
          this.remember(`· Blocked: ${reason}`);
          await this.miss(run, reason);
          await this.maybeEscalate();
          if (await this.maybeHandOff(run)) return;
          continue;
        }
        if (await this.takesPageWordsAway(action.url, seen)) {
          const approved = await this.confirmGate('address', true, {
            detail: msg('gate.detail.address', { site: displayOrigin(new URL(action.url).origin) }),
            ref: action.url.slice(0, 300),
          }, action);
          if (!approved) return this.refused();
        }
      }
      if (el && (action.action === 'click' || action.action === 'type')) {
        const go = await this.guard(action, el);
        if (go === 'stopped') return;
        if (go === 'no') {
          await this.maybeEscalate();
          if (await this.maybeHandOff(run)) return;
          continue;
        }
      }

      // 5b. Act (§2.4 step 5) with a before/after mutation probe.
      const probeBefore = await pageMutationProbe(run.id, run.tabId);
      if (this.aborted) continue;
      await this.dispatch(action, el);
      await sleep(350);

      // 6. Verify (§3.3: post-action verification, then wait-retry).
      let probeAfter = await pageMutationProbe(run.id, run.tabId);
      if (probeAfter === probeBefore) {
        await sleep(WAIT_RETRY_MS);
        probeAfter = await pageMutationProbe(run.id, run.tabId);
        if (probeAfter === probeBefore) {
          await this.row('failure', 'Retried', {
            target: 'after wait',
            ...say('log.nothingChanged'),
          });
          await this.miss(run, 'action fired, nothing happened');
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
      this.remember(historyLine(run.stepCount, action, verb, target, el?.name));
      // Remembered by name for the replay, never with a key in it.
      if (el && action.action === 'click') this.replayTrail.push({ role: el.role, name: redactKeys(el.name) });
      else if (action.action !== 'scroll') this.replayable = false;
      await this.row('action', verb, {
        target,
        ref: el ? `⟨${el.role} #${el.index}⟩` : undefined,
      });
      await this.checkpoint();
    }
  }

  // ------------------------------------------------- where a run may be ---

  // The page as it is now, or null when the run may not work there: it has
  // then stopped or parked, and nothing from that page reaches a model, a
  // step or a table. Every look at a page goes through here, a remembered
  // path's too, because a click or the page itself can lead anywhere.
  private async look(): Promise<Perception | null> {
    const tabId = this.run.tabId!;
    let seen = await this.perceiveSettled(tabId);
    // Signing in often passes through another site and comes back by itself.
    for (let i = 0; i < 4 && this.offList(seen.url) && !this.excluded(seen.url); i++) {
      await sleep(WAIT_RETRY_MS);
      const url = await evaluate<string>(this.run.id, tabId, 'location.href').catch(() => undefined);
      if (url && url !== seen.url) seen = await this.perceiveSettled(tabId);
    }
    if (this.excluded(seen.url)) {
      await this.stopWith('stopped:cap', msg('stop.excluded'));
      return null;
    }
    if (!this.offList(seen.url)) return seen;
    const site = displayOrigin(new URL(seen.url).origin);
    if (this.general) {
      await this.row('failure', 'Blocked', { target: seen.url, ...say('log.movedTo', { site }) });
      await this.parkBlocked(seen.url);
    } else {
      // Not back and on: the click that led here may have done something, and
      // doing it twice could be worse than stopping.
      const left = say('stop.leftSites', { site });
      await this.row('failure', 'Blocked', { target: seen.url, ...left });
      await this.stop('stopped:cap', left.note, left.noteMsg);
    }
    return null;
  }

  // Blank pages belong to no site. "Other sites" in an automation's
  // guardrails lets it go anywhere.
  private offList(url: string): boolean {
    if (originKey(url) == null) return false;
    if (this.general) return !originAllowed(url, this.run.origins);
    return !this.run.guardrails?.allowOffOrigin && !onAutomationSite(url, this.run.origins);
  }

  // ------------------------------------------------- before it is done ---

  // Every click and every field typed into passes here first, whether the
  // model picked it now or an earlier run did. 'no': not done, recorded as a
  // miss. 'stopped': the user said no.
  private async guard(
    action: Extract<AgentAction, { action: 'click' | 'type' }>,
    el: IndexedElement,
  ): Promise<'go' | 'no' | 'stopped'> {
    const { run } = this;
    const tabId = run.tabId!;
    const gone = async (): Promise<'no'> => {
      await this.row('failure', 'Retried', { ...say('log.notWhereItWas', { name: el.name }) });
      await this.miss(run, `${quoted(el.name, 120)} changed or is no longer there`);
      return 'no';
    };
    // What is there now, and what a click at that point would really reach.
    const at = async () => {
      const other = await otherControlAt(run.id, tabId, el).catch(() => undefined);
      return other === undefined ? null : { name: await currentName(run.id, tabId, el) ?? el.name, other };
    };
    const now = await at();
    if (!now) return gone();

    if (run.readOnly) {
      const blocked = await readOnlyBlockReason(action, el, async (e) =>
        !!now.other?.submit || isSubmitControl(run.id, tabId, e));
      if (blocked) {
        const reason = inEnglish(blocked);
        await this.row('failure', 'Blocked', { note: reason, noteMsg: blocked });
        this.remember(`· Blocked: ${reason}`);
        await this.miss(run, reason);
        return 'no';
      }
    }

    for (const name of [now.other?.name, el.name, now.name]) {
      const verdict = name ? gateFor({ name }) : null;
      if (!name || !verdict) continue;
      const approved = await this.confirmGate(verdict.kind, verdict.irreversible, {
        detail: detailFor(verdict.kind, name), ref: `⟨${el.role} #${el.index}⟩ ${name}`,
      }, action);
      if (!approved) {
        await this.refused();
        return 'stopped';
      }
      // The answer can take minutes. It was a yes to this, not to whatever
      // the page has put in its place since.
      const then = await at();
      if (then?.name !== now.name || then.other?.name !== now.other?.name) return gone();
      break;
    }
    return 'go';
  }

  // A conversation opening another site with this page's words in the address.
  // An automation has only the few sites the user gave it for its task.
  private async takesPageWordsAway(url: string, seen: Perception): Promise<boolean> {
    if (!this.general || originKey(seen.url) === originKey(url)) return false;
    const text = await evaluate<string>(this.run.id, this.run.tabId!, 'document.body ? document.body.innerText.slice(0, 500000) : ""').catch(() => '');
    const names = seen.elements.map((e) => e.name).join('\n');
    const said = [this.task.title, ...this.history.filter((h) => h.startsWith('You: '))].join('\n');
    return carriesPageWords(url, seen.url, `${seen.title}\n${names}\n${text ?? ''}`, said);
  }

  // ---------------------------------------------------- general mode ---

  private get general(): boolean {
    return this.run.kind === 'general';
  }

  private excluded(url: string): boolean {
    return this.guardrails.neverSendDomains.some((d) => d && url.includes(d));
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
    this.remember(`Asked: ${action.question}`);
    await this.row('question', 'Asked', { note: action.question, options: action.options });
    await this.pause('paused:input');
  }

  // The Blocked screen (UI §9.7) reads `no-access:<pattern>`: Grant access
  // asks Chrome for exactly that, then resumes the conversation.
  private async parkBlocked(url: string): Promise<void> {
    const u = new URL(url);
    this.remember(`· Blocked: ${u.hostname} needs the user's approval first`);
    this.run.state = 'queued';
    this.run.error = `no-access:${u.protocol}//${u.hostname}/*`;
    await this.checkpoint();
    this.deps.onStateChange?.(this.run);
  }

  // One live run per site (§3.4) applies to where a conversation goes, too.
  private async siteInUseReason(url: string): Promise<Msg | null> {
    if (!this.general) return null;
    const clash = findConflict([url], await db.runs.toArray(), this.run.id);
    return clash ? msg('log.inUse', { site: displayOrigin(clash.origin), task: clash.run.taskTitle }) : null;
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
    // Every page the run looks at passes here before anything from it can
    // reach a model, a step or a table: the start page, after every action,
    // after a replayed click. fail() ends the run with this reason.
    const off = offLimits(perception.url);
    if (off) throw new UserError(offLimitsStop(off));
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
  private navigationBlockReason(url: string): Msg | null {
    if (originKey(url) == null) return msg('log.scheme', { scheme: url.split(':')[0] ?? '' });
    if (isKeySite(url)) return msg('log.keySite', { site: displayOrigin(new URL(url).origin) });
    if (!this.offList(url)) return null;
    return msg('log.notThisAutomation', { site: displayOrigin(new URL(url).origin) });
  }

  private async callModel(perception: Perception, opts: { result?: boolean } = {}): Promise<ModelResult | null> {
    const { run, task } = this;
    try {
      // Tier 3 (§3.1): same element index, plus a screenshot of the page.
      const screenshotBase64 = this.escalation.tier >= 3 && await this.mayTakePictures()
        ? await takePicture(run.id, run.tabId!, perception.url)
        : undefined;
      return await this.deps.provider.call({
        prompt: {
          taskTitle: task.title,
          readOnly: run.readOnly,
          origins: run.origins,
          maxSteps: task.maxSteps,
          general: this.general,
          collect: this.collecting,
          credits: this.deps.mode === 'hosted',
          result: opts.result,
          language: LANGUAGE_IN_ENGLISH[this.lang],
          history: this.history,
          failureRecord: redactText(this.escalation.failurePrompt()),
          // Only the result needs the page's text; a step picks from the menu.
          menu: redactText(opts.result ? perception.readable : perception.menu),
          screenshotBase64,
        },
        model: this.deps.model,
      });
    } catch (err) {
      if (err instanceof PausedError) {
        await this.pauseFor(err);
        return null;
      }
      await this.accountUnusable(err);
      throw err;
    }
  }

  // An answer the agent couldn't use was billed all the same.
  private async accountUnusable(err: unknown): Promise<void> {
    if (err instanceof UnusableAnswer && err.usage) await this.account(err.usage).catch(() => {});
  }

  // Settings › Guardrails, read each time: switching it off counts at once.
  private async mayTakePictures(): Promise<boolean> {
    return picturesOn(await getSetting('guardrails', DEFAULT_GUARDRAILS));
  }

  // Tier 1 replay (§4.2–4.3): exact structural fingerprint match, then every
  // cached step is verified against the LIVE menu — expected role AND
  // accessible name — before it executes. One mismatch invalidates and we
  // re-observe at tier 2. Remembering a click isn't leave to repeat it: the
  // guardrails apply as if the model had just picked it, so a run that is
  // read only now stays read only, and Delete asks again.
  private async tryReplay(perception: Perception): Promise<'done' | 'replayed' | 'failed' | 'stopped' | 'none'> {
    const entry = await db.pageMemory.get(this.startFingerprint);
    if (!entry || entry.ttl < Date.now()) return 'none';
    const seq = entry.successes.find((s) => this.ownsSequence(s));
    if (!seq || seq.steps.length === 0) return 'none';

    const { run } = this;
    const tabId = run.tabId!;
    this.escalation.tier = 1;
    await this.checkpoint();
    const replay = plural('log.replay', seq.steps.length);
    await this.row('info', 'Replaying a remembered path', { note: inEnglish(replay), noteMsg: replay });

    for (const cached of seq.steps) {
      if (this.detached || this.aborted) return 'failed'; // the main loop ends it
      // Names were stored without keys (replayTrail), so compare them so.
      const el = perception.elements.find(
        (e) => redactKeys(e.name) === cached.name && e.role === cached.role,
      );
      if (!el) {
        await this.row('failure', 'Remembered path broke', {
          ...say('log.notWhereItWas', { name: cached.name }),
        });
        this.escalation.escalateTo(2);
        return 'failed';
      }
      const go = await this.guard({ action: 'click', index: el.index }, el);
      if (go === 'stopped') return 'stopped';
      if (go === 'no') {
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
            ...say('log.didNothing', { name: cached.name }),
          });
          this.escalation.escalateTo(2);
          return 'failed';
        }
      }
      run.stepCount += 1;
      // Kept for saveSuccesses(): if the agent has to finish the path, what is
      // remembered is all of it, not only the part it added.
      this.replayTrail.push(cached);
      this.remember(`${run.stepCount}. Clicked ${quoted(redactText(el.name), 120)}`);
      await this.row('action', 'Clicked', { target: el.name, ref: `⟨${el.role} #${el.index}⟩` });
      await this.checkpoint();
      const seen = await this.look();
      if (!seen) return 'stopped';
      perception = seen;
    }

    // Collecting: the path only leads to the list; reading it comes next.
    if (this.collecting) return 'replayed';
    return this.replayResult(perception);
  }

  // The path is done; what the page says today is the result. The words of
  // the first run could be wrong by now ("Three invoices are overdue"), so
  // the model writes them anew, in one call. If the page shows that something
  // is still missing, the agent takes over from here.
  private async replayResult(perception: Perception): Promise<'done' | 'failed' | 'stopped'> {
    const { run } = this;
    if (this.detached || this.aborted) return 'failed'; // the main loop ends it
    // The steps are done whatever happens to this call: a result that can't be
    // written doesn't undo them, and running again would repeat them.
    const without = async (): Promise<'done'> => {
      const m = msg('log.replayNoResult');
      await this.complete({ action: 'done', outcome: inEnglish(m) }, { outcomeMsg: m });
      return 'done';
    };
    const cap = run.guardrails?.maxCredits;
    if (cap != null && run.creditsUsed >= cap) return without();
    let result: ModelResult | null;
    try {
      result = await this.callModel(perception, { result: true });
    } catch (err) {
      if (this.aborted || !(err instanceof UserError)) throw err;
      return without();
    }
    if (!result) return 'stopped'; // paused: resuming goes on from the last step
    await this.account(result.usage);
    if (this.detached || this.aborted) return 'failed';
    const { action } = result;
    if (action.action === 'done') {
      await this.complete(action);
      return 'done';
    }
    await this.row('info', 'Remembered path broke', { ...say('log.replayNotEnough') });
    if (action.action === 'stuck') this.remember(`· Still missing: ${redactText(action.reason)}`);
    this.escalation.escalateTo(2);
    return 'failed';
  }

  private async saveSuccesses(action: Extract<AgentAction, { action: 'done' }>): Promise<void> {
    if (this.replayTrail.length === 0 || !this.replayable || !this.startFingerprint) return;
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

  private async miss(run: Run, summary: string): Promise<void> {
    this.escalation.noteMiss(run.stepCount, oneLine(summary));
    this.remember(`· ${redactText(summary)}`);
    await this.checkpoint();
  }

  private async maybeEscalate(): Promise<void> {
    if (!this.escalation.shouldEscalateToScreenshot()) return;
    if (await this.mayTakePictures()) {
      this.escalation.escalateTo(3);
      await this.row('info', 'Escalated to a screenshot', { ...say('log.menuNotEnough') });
    } else if (this.escalation.misses === 1) {
      await this.row('info', 'Retried', { ...say('log.picturesOff') });
    }
  }

  private async maybeHandOff(run: Run): Promise<boolean> {
    // Tier 3, a picture, is the highest there is; without pictures, tier 2.
    if (!this.escalation.shouldHandOff(await this.mayTakePictures() ? 3 : 2)) return false;
    await this.stuck({
      action: 'stuck',
      reason: "Couldn't make progress after repeated attempts",
      tried: this.escalation.failures.slice(-3).map((f) => f.summary),
      help: 'Describe it differently, with the button or link named exactly as the page shows it.',
    });
    return true;
  }

  private async confirmGate(
    kind: Gate['kind'],
    irreversible: boolean,
    what: { detail: Msg; ref: string },
    action: AgentAction,
  ): Promise<boolean> {
    const gate: Gate = {
      id: crypto.randomUUID(),
      runId: this.run.id,
      stepN: this.run.stepCount + 1,
      kind,
      detail: redactKeys(inEnglish(what.detail)),
      detailMsg: redactMsgKeys(what.detail),
      ref: redactKeys(what.ref),
      irreversible,
      approveLabel: inEnglish(approveLabelFor(kind, action)),
      approveMsg: approveLabelFor(kind, action),
      stopLabel: 'Stop here',
      status: 'pending',
      createdAt: Date.now(),
    };
    await db.gates.put(gate);
    await this.row('gate', 'Needs your approval', { ref: gate.ref, note: gate.detail, noteMsg: gate.detailMsg });
    await this.transition('paused:gate');
    return new Promise<boolean>((resolve) => {
      this.gateWaiters.set(gate.id, async (yes) => {
        const approved = yes && !this.aborted;
        await db.gates.update(gate.id, { status: approved ? 'approved' : 'stopped', resolvedAt: Date.now() });
        if (approved) await this.transition('running');
        resolve(approved);
      });
    });
  }

  // "Stop here", or Stop on the whole run while it was asking.
  private async refused(): Promise<void> {
    if (this.detached) return;
    if (this.aborted) return this.stop('stopped:user');
    return this.stopWith('stopped:user', msg('stop.atGate'));
  }

  private async dispatch(action: AgentAction, el: IndexedElement | undefined): Promise<void> {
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
    extra: { datasetId?: string; outcomeMsg?: Msg } = {},
  ): Promise<void> {
    this.run.stepCount += 1;
    this.run.outcome = action.outcome;
    this.run.outcomeMsg = extra.outcomeMsg;
    this.run.files = action.files;
    if (this.general) {
      // A conversation's Done answers one instruction; it records what that
      // instruction cost, and the conversation can carry on afterwards.
      this.remember(`Done: ${action.outcome}`);
      await this.row('system', 'Done', {
        note: action.outcome,
        noteMsg: extra.outcomeMsg,
        tokens: (this.run.tokens ?? 0) - this.segmentStart.tokens,
        datasetId: extra.datasetId,
      });
      if (this.overLimit()) return this.archive();
      await this.stop('complete');
      return;
    }
    await this.row('system', 'Done', { note: action.outcome, noteMsg: extra.outcomeMsg, datasetId: extra.datasetId });
    await this.saveSuccesses(action);
    await this.stop('complete');
    await this.updateMeterOnComplete();
  }

  // reasonMsg: set when code, not the model, wrote the reason.
  private async stuck(action: Extract<AgentAction, { action: 'stuck' }>, reasonMsg?: Msg): Promise<void> {
    await this.row('failure', "Couldn't make progress", { note: action.reason, noteMsg: reasonMsg });
    await db.audit.add({
      ts: Date.now(), runId: this.run.id, taskId: this.task.id,
      type: 'stuck', summary: action.reason,
      meta: { tried: action.tried, help: action.help },
    });
    await this.stop('stopped:stuck', action.reason, reasonMsg);
  }

  private async stopWith(state: RunState, reason: Msg): Promise<void> {
    return this.stop(state, inEnglish(reason), reason);
  }

  private async stop(state: RunState, note?: string, noteMsg?: Msg): Promise<void> {
    this.run.state = state;
    this.run.endedAt = Date.now();
    if (note) this.run.error = note;
    if (noteMsg) this.run.errorMsg = noteMsg;
    await this.checkpoint();
    this.deps.onStateChange?.(this.run);
    await db.audit.add({
      ts: Date.now(), runId: this.run.id, taskId: this.task.id,
      type: 'run:end', summary: `${state}${note ? ` — ${note}` : ''}`,
      meta: { steps: this.run.stepCount, credits: this.run.creditsUsed },
    });
  }

  // Out of credits, signed out, or the user's key was refused.
  private async pauseFor(err: PausedError): Promise<void> {
    const { state, error } = pausedAs(err);
    this.run.error = error;
    return this.pause(state);
  }

  private async pause(state: RunState): Promise<void> {
    this.run.state = state;
    await this.checkpoint();
    this.deps.onStateChange?.(this.run);
  }

  private async fail(err: unknown): Promise<void> {
    // Stop lets go of the tab at once, so a step in flight fails: that is the
    // stop, not an error.
    // The word that the tab was let go can arrive just after the failure.
    if (!this.aborted) await sleep(300);
    if (this.detached) return;
    if (this.aborted) return this.stop('stopped:user').catch(() => {});
    // The English text is kept for the record; what the user reads is our own
    // sentence, never a program's message.
    const message = redactKeys(err instanceof Error ? err.message : String(err));
    const noteMsg = err instanceof UserError ? redactMsgKeys(err.msg) : msg('error.unexpected');
    await this.row('failure', 'Stopped', { note: message, noteMsg }).catch(() => {});
    await this.stop('stopped:cap', message, noteMsg).catch(() => {});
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
      picker?: PickerState; datasetId?: string; verbMsg?: Msg; noteMsg?: Msg;
    } = {},
  ): Promise<void> {
    // Actions, Done, questions and column pickers already incremented
    // stepCount; failures refer to the upcoming step; info rows carry no
    // number, and neither does Archived, which isn't a step.
    const counted = (kind === 'action' || kind === 'system' || kind === 'question' || kind === 'columns') &&
      !(kind === 'system' && verb === 'Archived');
    const n = counted ? this.run.stepCount : kind === 'failure' ? this.run.stepCount + 1 : 0;
    // Rows quote pages and errors; a key in either is never stored.
    await db.steps.add({
      runId: this.run.id,
      n,
      ts: Date.now(),
      tier: this.escalation.tier,
      kind,
      verb,
      verbMsg: redactMsgKeys(extra.verbMsg),
      target: extra.target == null ? undefined : redactKeys(extra.target),
      ref: extra.ref,
      note: extra.note == null ? undefined : redactKeys(extra.note),
      noteMsg: redactMsgKeys(extra.noteMsg),
      options: extra.options?.map((o) => redactKeys(o)),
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
      await this.row('info', 'The page looks different', { note: this.healthReason, noteMsg: this.healthMsg });
      this.remember(`· The saved columns don't read this page: ${this.healthReason}`);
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
      if (!opts.quiet) await this.collectMiss(msg('log.noListHere'));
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
      else await this.collectMiss(msg('log.noListFits'));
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
    const items = plural('log.items', cand.count);
    await this.row('columns', 'Choose the columns', { picker: state, note: inEnglish(items), noteMsg: items });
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
      const nothing = msg('result.nothingSaved');
      await this.complete({ action: 'done', outcome: inEnglish(nothing) }, { outcomeMsg: nothing });
      return 'stop';
    }
    await this.stopWith('stopped:user', msg('stop.setupCancelled'));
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
      const gone = msg('attention.listGone', { reason: this.healthMsg ?? '' });
      await this.stuck({
        action: 'stuck',
        reason: inEnglish(gone),
        tried: ['Read the page with the confirmed columns'],
        help: 'Open the page with the list and run it again.',
      }, gone);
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
        return this.showPicker({ ...fresh, note: inEnglish(msg('log.noOtherList')), noteMsg: msg('log.noOtherList') });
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
    if (!det || det.candidates.length === 0) return this.needsAttention(msg('attention.noList'));
    const labels = await this.callLabel({ taskTitle: this.task.title, candidates: det.candidates, columns: columnNames(old) });
    if (!labels) return 'stop';
    const cand = det.candidates[labels.list - 1];
    const fixed = cand ? repairRecipe(old, cand, labels, det.url) : null;
    if (!fixed) return this.needsAttention(msg('attention.columnsLost'));
    const res = await this.collectRows(fixed, this.datasetId());
    if (!res) return this.needsAttention(msg('attention.pageChanged', { reason: this.healthMsg ?? '' }));
    const collect = { ...this.task.collect!, recipe: fixed };
    await db.tasks.update(this.task.id, { collect });
    this.task = { ...this.task, collect };
    await this.row('info', 'Found the columns again', say('log.pageChanged'));
    await this.finishCollect(fixed, res, false);
    return 'stop';
  }

  private async needsAttention(reasonMsg: Msg): Promise<'stop'> {
    const reason = inEnglish(reasonMsg);
    if (!this.general && this.task.collect) {
      const collect = { ...this.task.collect, attention: { reason, reasonMsg, at: Date.now() } };
      await db.tasks.update(this.task.id, { collect });
      this.task = { ...this.task, collect };
    }
    await this.stuck({
      action: 'stuck',
      reason,
      tried: ['Read the page with the saved columns', 'Looked for the same columns again'],
      help: 'Run it yourself and confirm the columns again.',
    }, reasonMsg);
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
          this.healthMsg = health.reasonMsg;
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
    await this.row('info', 'Collected', { ...say('log.collected', { found: res.found, fresh }), datasetId: id });
    if (!this.general && this.task.collect?.attention) {
      const { attention: _cleared, ...collect } = this.task.collect;
      await db.tasks.update(this.task.id, { collect });
      this.task = { ...this.task, collect };
    }
    const outcomeMsg = setup
      ? (fresh > 0 ? plural('result.saved', fresh) : msg('result.nothingYet'))
      : (fresh > 0 ? plural('result.savedNew', fresh) : msg('result.nothingNew'));
    await this.complete({ action: 'done', outcome: inEnglish(outcomeMsg) }, { datasetId: id, outcomeMsg });
  }

  private async collectMiss(reason: Msg): Promise<void> {
    const summary = inEnglish(reason);
    await this.row('failure', 'Not here', { note: summary, noteMsg: reason });
    await this.miss(this.run, summary);
    await this.maybeEscalate();
  }

  private async callLabel(input: LabelInput): Promise<LabelAnswer | null> {
    try {
      const r = await this.deps.provider.label({
        label: { ...input, language: LANGUAGE_IN_ENGLISH[this.lang] },
        model: this.deps.model,
      });
      await this.account(r.usage);
      await this.checkpoint();
      return { list: r.label.list, fields: r.label.fields, key: r.label.key ?? null };
    } catch (err) {
      if (err instanceof PausedError) {
        await this.pauseFor(err);
        return null;
      }
      await this.accountUnusable(err);
      throw err;
    }
  }

  // ------------------------------------------------- conversation limit ---

  private overLimit(): boolean {
    return this.general && (this.run.tokens ?? 0) >= conversationLimit(this.guardrails);
  }

  private async archive(): Promise<void> {
    this.run.archived = true;
    await this.row('system', 'Archived', say('log.archived', { limit: formatTokens(conversationLimit(this.guardrails)) }));
    await this.stop('complete');
  }

  private async account(usage: ModelResult['usage']): Promise<void> {
    const usd = this.callUsd(usage);
    // On the user's own key the provider's reported cost is the truth, so the
    // per-run cap counts it too (1 credit = $0.001), priced model or not.
    const credits = this.deps.mode === 'byok' && usage.cost !== undefined
      ? Math.max(0, Math.ceil(usage.cost * 1e6 - 1e-6)) / 1000
      : creditsFor(usage, this.deps.model);
    // Kept to the thousandth, as billed, so the stored sum has no float noise.
    this.run.creditsUsed = Math.round((this.run.creditsUsed + credits) * 1000) / 1000;
    this.run.tokens = (this.run.tokens ?? 0) + usage.prompt_tokens + usage.completion_tokens;
    if (usd === null) this.run.unpriced = true;
    else this.run.costUsd = (this.run.costUsd ?? 0) + usd;
    await this.meterUsage(usage, usd);
  }

  // What a call cost in dollars: on the user's own key, what the provider
  // reported, else the price list. Null when neither knows the model.
  private callUsd(usage: ModelResult['usage']): number | null {
    if (this.deps.mode === 'byok' && usage.cost !== undefined) return usage.cost;
    return this.deps.model.unpriced ? null : usdFor(usage, this.deps.model);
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

  private async meterUsage(usage: ModelResult['usage'], usd: number | null): Promise<void> {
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
      meter.byokUnpricedTokens = 0;
      meter.monthBucket = monthBucket();
    }
    const tokens = usage.prompt_tokens + usage.completion_tokens;
    meter.byokTokens += tokens;
    if (usd === null) meter.byokUnpricedTokens = (meter.byokUnpricedTokens ?? 0) + tokens;
    else meter.byokCostUsd += usd;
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

function detailFor(kind: Gate['kind'], called: string): Msg {
  const name = { name: called };
  switch (kind) {
    case 'payment': return msg('gate.detail.payment', name);
    case 'delete': return msg('gate.detail.delete', name);
    case 'send': return msg('gate.detail.send', name);
    case 'upload': return msg('gate.detail.upload', name);
    case 'file-overwrite': return msg('gate.detail.overwrite', name);
    case 'never-touch': return msg('gate.detail.neverTouch', name);
    default: return msg('gate.detail.other', name);
  }
}

function approveLabelFor(kind: Gate['kind'], action: AgentAction): Msg {
  switch (kind) {
    case 'payment': return msg('gate.approve.payment');
    case 'delete': return msg('gate.approve.delete');
    case 'send': return msg('gate.approve.send');
    case 'upload': return msg('gate.approve.upload');
    case 'file-overwrite': return msg('gate.approve.overwrite');
    case 'address': return msg('gate.approve.address');
    default: return msg(action.action === 'type' ? 'gate.approve.type' : 'gate.approve.do');
  }
}

// A row note written by code: English for the model's history, plus the key.
function say(key: Key, params?: Params): { note: string; noteMsg: Msg } {
  const m = msg(key, params);
  return { note: inEnglish(m), noteMsg: m };
}
