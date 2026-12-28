// Run controller (spec §6.2 background/run-controller.ts). Owns the run
// registry, tab + debugger attach, concurrency bounds (§3.4), badge sync,
// gate detach timers, and onDetach → paused:detached mapping (§3.5).
// Holds no durable state — runs live in Dexie; this is orchestration only.
import { db, getSetting } from '../memory/db';
import { DEFAULT_WORKER_URL } from '../shared/build';
import { closeOffscreen, ensureOffscreen, hasOffscreen } from './offscreen';
import { refusalFor } from '../shared/concurrency';
import { fail, UserError } from '../shared/messages';
import { approvedOrigins, firstKeySite, permissionPattern, taskOrigins } from '../shared/origins';
import { redactKeys } from '../llm/redact';
import { isWaitingOnUser, needsAccount, outcomeKey } from '../shared/run-stats';
import {
  conversationLimit, DEFAULT_GUARDRAILS, isPaused, isTerminal,
  type DetachReason, type PickerDecision, type Run,
} from '../shared/types';
import { deleteDatasets } from '../collect/store';
import { NOTIFY_DICTIONARIES } from '../i18n/notify';
import { inEnglish, inLanguage, msg, resolveLanguage, type Msg } from '../i18n/core';

const GATE_DETACH_ALARM = 'gate-detach:'; // §3.4: detach after 3 min on a gate

const attachedRuns = new Map<number, string>(); // tabId → runId (ephemeral)

// The offscreen document's listener takes a beat to register after
// createDocument resolves — retry instead of racing it.
export async function sendToOffscreen(msg: Record<string, unknown>, attempts = 6): Promise<void> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      await chrome.runtime.sendMessage(msg);
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

// §3.4 checks, shared by every path that puts a run on a tab. Two runs sharing
// a cookie jar make each other's element index stale.
export async function capacityError(origins: string[], exceptRunId?: string): Promise<Msg | null> {
  return refusalFor(origins, await db.runs.toArray(), exceptRunId);
}

export async function startRun(
  taskId: string,
  opts: { scheduled?: boolean; readOnly?: boolean; setup?: boolean } = {},
): Promise<{ runId?: string; error?: string; errorMsg?: Msg }> {
  const task = await db.tasks.get(taskId);
  if (!task) return fail(msg('error.automationNotFound'));

  const origins = taskOrigins(task);
  // Saving refuses these too; this holds for automations saved before.
  const keySite = firstKeySite(origins);
  if (keySite) return fail(msg('error.keySite', { site: keySite }));
  const refusal = await capacityError(origins);
  if (refusal) return fail(refusal);

  // Runtime per-site grants (§6.1): no grant → the run parks as blocked and
  // the panel's Blocked screen (UI §9.7) offers Grant access. Park on the first
  // origin still missing; resuming re-checks and parks again if another is too.
  const missing: string[] = [];
  for (const origin of origins) {
    const granted = await chrome.permissions.contains({ origins: [permissionPattern(origin)] });
    if (!granted) missing.push(origin);
  }
  const hasAccess = missing.length === 0;

  const run: Run = {
    id: crypto.randomUUID(),
    kind: 'automation',
    taskId,
    taskTitle: task.title,
    state: 'queued',
    origins,
    readOnly: opts.readOnly ?? task.readOnly,
    maxSteps: task.maxSteps,
    stepCount: 0,
    creditsUsed: 0,
    tier: 2,
    scheduled: opts.scheduled ?? false,
    startedAt: Date.now(),
    lastActivityAt: Date.now(),
    // Collect data: the run that learns the columns (Compose's "OK, find the
    // columns", or "Run and re-learn"). Later runs read with the recipe.
    ...(opts.setup ? { setup: true } : {}),
    ...(hasAccess ? {} : { error: `no-access:${missing[0]}/*` }),
  };
  await db.runs.put(run);
  await db.tasks.update(taskId, { missedReason: undefined, missedMsg: undefined });
  await db.audit.add({ ts: Date.now(), runId: run.id, taskId, type: 'run:start', summary: task.title });

  if (!hasAccess) {
    await notifyIfUnattended(run);
    await refreshBadge();
    return { runId: run.id }; // parked; resume happens via the Blocked screen
  }

  try {
    const tab = await openTab(task.site);
    if (tab?.id == null) throw new UserError(msg('error.noTabRun'));
    await db.runs.update(run.id, { tabId: tab.id });
    await attachDebugger(tab.id, run.id);
    await ensureOffscreen();
    await sendToOffscreen({ type: 'loop:start', runId: run.id });
  } catch (err) {
    // Left as it is, the run would sit there as "Starting" and keep its site
    // and its slot from every later one.
    const why = err instanceof UserError ? err.msg : msg('error.startFailed', { detail: redactKeys(String(err)) });
    await db.runs.update(run.id, { state: 'stopped:cap', endedAt: Date.now(), error: inEnglish(why), errorMsg: why });
    await detachForRun(run.id);
    await refreshBadge();
    return { runId: run.id, ...fail(why) };
  }
  await refreshBadge();
  return { runId: run.id };
}

// Chrome can be running with no window open (always possible on a Mac).
async function openTab(url: string): Promise<chrome.tabs.Tab | undefined> {
  return chrome.tabs.create({ url, active: true })
    .catch(async () => (await chrome.windows.create({ url }))?.tabs?.[0]);
}

// Nobody is watching a scheduled run, so it says when it needs someone.
export async function notifyIfUnattended(run: Run): Promise<void> {
  if (!run.scheduled) return;
  const waiting = isWaitingOnUser(run) && run.state !== 'paused:detached'; // that one has its own
  if (!waiting && run.state !== 'stopped:stuck' && run.state !== 'stopped:cap') return;
  await notify(
    msg(waiting ? 'notify.scheduleWaiting' : 'notify.scheduleStopped'),
    msg('notify.scheduleFailedBody', { task: run.taskTitle, error: msg(outcomeKey(run)) }),
  );
}

// ------------------------------------------------- general conversations ---

// The sites a conversation may use: every granted host permission except
// model providers and the hosted Worker. Taken fresh at each start and each
// new instruction, so a site granted in between is usable straight away.
async function approvedSiteSnapshot(): Promise<string[]> {
  const { origins = [] } = await chrome.permissions.getAll();
  const worker = await getSetting<string>('backend.workerUrl', DEFAULT_WORKER_URL);
  return approvedOrigins(origins, worker);
}

// collect: the Collect data toggle under the message box, as it was when
// this instruction was sent.
async function addInstruction(runId: string, text: string, collect = false): Promise<void> {
  await db.steps.add({
    runId, n: 0, ts: Date.now(), tier: 2,
    kind: 'instruction', verb: 'You', note: text,
    ...(collect ? { collect: true } : {}),
  });
  await db.runs.update(runId, { lastActivityAt: Date.now() });
}

// Over its token limit, a conversation is read only: a new one carries on.
async function archivedReason(run: Run): Promise<Msg | null> {
  if (run.archived) return msg('error.limitReached');
  const guardrails = await getSetting('guardrails', DEFAULT_GUARDRAILS);
  if ((run.tokens ?? 0) >= conversationLimit(guardrails)) {
    return msg('error.limitReached');
  }
  return null;
}

// A tab the conversation can drive: its own if still open, else a new one on
// the site it was last on.
async function ensureConversationTab(run: Run): Promise<number> {
  const alive = run.tabId != null && (await chrome.tabs.get(run.tabId).catch(() => null)) != null;
  if (alive) return run.tabId!;
  const tab = await chrome.tabs.create({ url: run.activeOrigin ?? 'about:blank', active: true });
  if (tab.id == null) throw new UserError(msg('error.noTabConversation'));
  return tab.id;
}

export async function startGeneral(
  instruction: string,
  readOnly: boolean,
  collect = false,
): Promise<{ runId?: string; error?: string; errorMsg?: Msg }> {
  // A key pasted into an instruction is never stored, nor sent.
  const text = redactKeys(instruction.trim());
  if (!text) return fail(msg('error.emptyInstruction'));
  const refusal = refusalFor([], await db.runs.toArray());
  if (refusal) return fail(refusal);

  const now = Date.now();
  const run: Run = {
    id: crypto.randomUUID(),
    kind: 'general',
    taskId: '',
    taskTitle: text,
    state: 'queued',
    origins: await approvedSiteSnapshot(),
    readOnly,
    maxSteps: 0,
    stepCount: 0,
    creditsUsed: 0,
    tier: 2,
    scheduled: false,
    startedAt: now,
    lastActivityAt: now,
    ...(collect ? { collect: true } : {}),
  };
  await db.runs.put(run);
  await addInstruction(run.id, text, collect);
  await db.audit.add({ ts: now, runId: run.id, type: 'general:start', summary: text.slice(0, 200) });

  // A blank tab: the agent opens whichever approved site the instruction needs.
  const tab = await chrome.tabs.create({ url: 'about:blank', active: true });
  if (tab.id == null) return fail(msg('error.noTabConversation'));
  await db.runs.update(run.id, { tabId: tab.id });
  await attachDebugger(tab.id, run.id);
  await ensureOffscreen();
  await sendToOffscreen({ type: 'loop:start', runId: run.id });
  await refreshBadge();
  return { runId: run.id };
}

// The run is working (or waiting at a gate) and will read the instruction
// before its next step.
function loopIsLive(run: Run): boolean {
  return run.state === 'queued' && !run.error?.startsWith('no-access:')
    || run.state === 'planning' || run.state === 'running' || run.state === 'paused:gate';
}

export async function sendInstruction(runId: string, text: string): Promise<{ error?: string; errorMsg?: Msg }> {
  const run = await db.runs.get(runId);
  if (!run || run.kind !== 'general') return fail(msg('error.conversationNotFound'));
  const instruction = redactKeys(text.trim());
  if (!instruction) return fail(msg('error.typeFirst'));
  const archived = await archivedReason(run);
  if (archived) return fail(archived);
  const collect = !!run.collect;

  if (loopIsLive(run)) {
    await addInstruction(runId, instruction, collect);
    return {};
  }
  // Paused for a reason of its own (tab detached, credits, licence, sign-in):
  // note the instruction and take the usual resume path, which re-checks that
  // reason.
  if (run.state === 'paused:detached' || needsAccount(run)) {
    await addInstruction(runId, instruction, collect);
    return resumeRun(runId);
  }
  // Finished, stopped, waiting on an answer, or parked on Blocked (a new
  // instruction can route around the site it was blocked on): carry on.
  // It needs a slot again, and its current site must be free.
  const refusal = refusalFor(run.activeOrigin ? [run.activeOrigin] : [], await db.runs.toArray(), runId);
  if (refusal) return fail(refusal);
  await addInstruction(runId, instruction, collect);
  return continueConversation(run);
}

// The Collect data toggle under a conversation's message box. It applies to
// whatever is sent while it's on.
export async function setConversationCollect(runId: string, on: boolean): Promise<void> {
  await db.runs.update(runId, { collect: on });
}

// ---------------------------------------------------------- column picker ---

// The user answered the column picker: record it on the picker's step and
// let the loop carry on from there.
export async function decideColumns(runId: string, decision: PickerDecision): Promise<{ error?: string; errorMsg?: Msg }> {
  const run = await db.runs.get(runId);
  if (!run) return fail(msg('error.runNotFound'));
  const rows = await db.steps.where('runId').equals(runId).filter((s) => s.kind === 'columns').toArray();
  const step = rows.sort((a, b) => a.id! - b.id!).pop();
  if (!step?.picker || step.picker.handled || step.id == null) return fail(msg('error.columnsDone'));
  if (decision.kind === 'confirm' && decision.columns.length === 0) return fail(msg('error.keepOneColumn'));
  await db.steps.update(step.id, { picker: { ...step.picker, decision } });
  if (run.state !== 'paused:input') return {}; // the loop is live and will read it
  return resumeInput(run);
}

// A run waiting in paused:input holds no slot and no debugger. Taking it up
// again needs both, and its tab.
async function resumeInput(run: Run): Promise<{ error?: string; errorMsg?: Msg }> {
  if (run.kind === 'general') {
    const refusal = refusalFor(run.activeOrigin ? [run.activeOrigin] : [], await db.runs.toArray(), run.id);
    if (refusal) return fail(refusal);
    return continueConversation(run);
  }
  const refusal = await capacityError(run.origins, run.id);
  if (refusal) return fail(refusal);
  let tabId = run.tabId;
  const alive = tabId != null && (await chrome.tabs.get(tabId).catch(() => null)) != null;
  if (!alive) {
    const task = await db.tasks.get(run.taskId);
    const tab = await chrome.tabs.create({ url: task?.site ?? 'about:blank', active: true });
    if (tab.id == null) return fail(msg('error.noTabRun'));
    tabId = tab.id;
  }
  await db.runs.update(run.id, { tabId, state: 'running' });
  await attachDebugger(tabId!, run.id);
  await ensureOffscreen();
  await sendToOffscreen({ type: 'run:resume-loop', runId: run.id });
  await refreshBadge();
  return {};
}

// How to wake a run up. One that was refused before its first step (no
// credits, no licence, signed out) starts from the top, so the loop records
// what it runs on; billing is part of that record.
function wake(run: Run): { state: 'queued' | 'running'; message: 'loop:start' | 'run:resume-loop' } {
  return run.billing == null
    ? { state: 'queued', message: 'loop:start' }
    : { state: 'running', message: 'run:resume-loop' };
}

async function continueConversation(run: Run): Promise<{ error?: string; errorMsg?: Msg }> {
  const tabId = await ensureConversationTab(run);
  const { state, message } = wake(run);
  await db.runs.update(run.id, {
    tabId,
    state,
    origins: await approvedSiteSnapshot(),
    endedAt: undefined,
    error: undefined,
    errorMsg: undefined,
    detachReason: undefined,
  });
  await attachDebugger(tabId, run.id);
  await ensureOffscreen();
  await sendToOffscreen({ type: message, runId: run.id });
  await refreshBadge();
  return {};
}

// After the user grants the site a conversation was blocked on.
async function resumeBlockedConversation(run: Run): Promise<{ error?: string; errorMsg?: Msg }> {
  const pattern = run.error!.slice('no-access:'.length);
  if (!(await chrome.permissions.contains({ origins: [pattern] }))) {
    return fail(msg('error.accessNotGranted'));
  }
  const refusal = refusalFor(run.activeOrigin ? [run.activeOrigin] : [], await db.runs.toArray(), run.id);
  if (refusal) return fail(refusal);
  return continueConversation(run);
}

// A conversation is deleted with its steps and the tables it collected,
// except tables saved as an automation since; automations go via task:delete.
export async function deleteConversation(runId: string): Promise<void> {
  const run = await db.runs.get(runId);
  if (!run || run.kind !== 'general') return;
  if (!isTerminal(run.state)) await stopRun(runId);
  const tables = await db.datasets.where('runId').equals(runId).filter((d) => d.taskId === '').primaryKeys();
  await deleteDatasets(tables);
  await db.transaction('rw', db.runs, db.steps, db.gates, async () => {
    await db.steps.where('runId').equals(runId).delete();
    await db.gates.where('runId').equals(runId).delete();
    await db.runs.delete(runId);
  });
  await refreshBadge();
}

// An instruction written while the loop was finishing can land after its last
// check. The loop then exits with that instruction unread — pick it up here.
async function hasUnreadInstruction(runId: string): Promise<boolean> {
  const last = await db.steps.where('runId').equals(runId).last();
  return last?.kind === 'instruction';
}

// ------------------------------------------------------------- shared ---

export async function stopRun(runId: string): Promise<void> {
  await chrome.runtime.sendMessage({ type: 'run:abort', runId }).catch(() => {});
  // The loop writes stopped:user itself; if it isn't live, write it here.
  const run = await db.runs.get(runId);
  if (run && !isTerminal(run.state)) {
    await db.runs.update(runId, { state: 'stopped:user', endedAt: Date.now() });
    await detachForRun(runId);
  }
  await closeGates(runId);
  await refreshBadge();
}

// What an ended run was still asking: a later yes must find nothing to do.
async function closeGates(runId: string): Promise<void> {
  await db.gates.where('runId').equals(runId).filter((g) => g.status === 'pending')
    .modify({ status: 'stopped', resolvedAt: Date.now() });
}

export async function stopAllRuns(): Promise<void> {
  const active = (await db.runs.toArray()).filter((r) => !isTerminal(r.state));
  await Promise.all(active.map((r) => stopRun(r.id)));
}

// Before everything is erased: when this returns, no loop is left to write
// anything. A closed document can't report that its loops ended, so their
// tabs are let go here.
export async function endAllRuns(): Promise<void> {
  const active = (await db.runs.toArray()).filter((r) => !isTerminal(r.state));
  const tabs = new Set([...attachedRuns.keys(), ...active.flatMap((r) => r.tabId ?? [])]);
  await stopAllRuns();
  await closeOffscreen();
  attachedRuns.clear();
  await Promise.all([...tabs].map((tabId) => chrome.debugger.detach({ tabId }).catch(() => {})));
}

// When the service worker starts and there is no offscreen document, Chrome was
// closed (or the extension updated) in the middle of whatever still says it is
// working. Those runs would keep their site and slot from every later one.
// What they are is read before anything else gets to start a run.
export async function endInterruptedRuns(): Promise<void> {
  const [runs, loopsAlive] = await Promise.all([db.runs.toArray(), hasOffscreen()]);
  if (loopsAlive) return;
  // Closing Chrome can also reach us as "the tab was closed". A run the user
  // started can be resumed from there; a scheduled one makes way for the next.
  const cut = runs.filter((r) => loopIsLive(r) || (r.scheduled && r.state === 'paused:detached'));
  const why = msg('error.interrupted');
  for (const { id } of cut) {
    await closeGates(id);
    await db.runs.update(id, { state: 'stopped:cap', endedAt: Date.now(), error: inEnglish(why), errorMsg: why });
    await notifyIfUnattended((await db.runs.get(id))!);
  }
  if (cut.length > 0) await refreshBadge();
}

export async function resumeRun(runId: string): Promise<{ error?: string; errorMsg?: Msg }> {
  const run = await db.runs.get(runId);
  if (!run) return fail(msg('error.nothingToResume'));

  // Blocked runs (UI §9.7): parked as queued + no-access error. The Blocked
  // screen's Grant access resolves the permission, then resumes — now we can
  // actually open the tab and start the loop.
  if (run.error?.startsWith('no-access:') && run.kind === 'general') {
    return resumeBlockedConversation(run);
  }
  if (run.error?.startsWith('no-access:')) {
    const task = await db.tasks.get(run.taskId);
    if (!task) return fail(msg('error.automationNotFound'));
    // Re-check every allowed origin; park again on the next one still missing.
    for (const origin of taskOrigins(task)) {
      const granted = await chrome.permissions.contains({ origins: [permissionPattern(origin)] });
      if (!granted) {
        await db.runs.update(runId, { error: `no-access:${origin}/*` });
        await refreshBadge();
        return fail(msg('error.accessNotGranted'));
      }
    }
    // A parked run holds no slot, so the §3.4 checks apply as for a new run.
    const refusal = await capacityError(run.origins, runId);
    if (refusal) return fail(refusal);
    const tab = await chrome.tabs.create({ url: task.site, active: true });
    if (tab.id == null) return fail(msg('error.noTabRun'));
    await db.runs.update(runId, { tabId: tab.id, error: undefined, state: 'queued' });
    await attachDebugger(tab.id, runId);
    await ensureOffscreen();
    await sendToOffscreen({ type: 'loop:start', runId });
    await refreshBadge();
    return {};
  }

  if (!isPaused(run.state)) return fail(msg('error.nothingToResume'));

  if (run.state === 'paused:gate') return fail(msg('error.approvalFirst'));
  if (run.state === 'paused:input') return fail(msg('error.answerFirst'));

  // Re-establish a controllable tab (§9.8: target_closed → reopen first). A
  // run that waited for a payment may have lost its tab too.
  const tabAlive = run.tabId != null && (await chrome.tabs.get(run.tabId).catch(() => null)) != null;
  if (!tabAlive) {
    const site = run.kind === 'general'
      ? run.activeOrigin
      : (await db.tasks.get(run.taskId))?.site;
    const tab = await chrome.tabs.create({ url: site ?? 'about:blank', active: true });
    run.tabId = tab.id;
  }
  const { state, message } = wake(run);
  await db.runs.update(runId, { tabId: run.tabId, state, detachReason: undefined, error: undefined, errorMsg: undefined });

  // Loops detach on every pause (gate timer, credits, auth) — re-attach
  // before resuming regardless of the paused flavour.
  if (run.tabId != null) await attachDebugger(run.tabId, runId);

  await ensureOffscreen();
  await sendToOffscreen({ type: message, runId });
  await refreshBadge();
  return {};
}

export async function resolveGate(gateId: string, approved: boolean): Promise<void> {
  const gate = await db.gates.get(gateId);
  if (!gate) return;
  const run = await db.runs.get(gate.runId);
  if (gate.status !== 'pending' || run?.state !== 'paused:gate') return; // already answered, or the run has ended
  await db.gates.update(gateId, { status: approved ? 'approved' : 'stopped', resolvedAt: Date.now() });
  await chrome.alarms.clear(GATE_DETACH_ALARM + gate.runId);

  if (run) {
    // §3.4: the debugger may have been detached while waiting — re-attach.
    if (approved && run.tabId != null && attachedRuns.get(run.tabId) !== run.id) {
      await attachDebugger(run.tabId, run.id);
    }
    await chrome.runtime.sendMessage({ type: 'gate:resolved', runId: gate.runId, gateId, approved }).catch(() => {});
    if (!approved && run.state === 'paused:gate') {
      await db.runs.update(run.id, { state: 'stopped:user', endedAt: Date.now() });
      await detachForRun(run.id);
    }
  }
  await refreshBadge();
}

// Runs paused on a gate detach their debugger after 3 minutes (§3.4) so the
// banner doesn't sit there indefinitely.
async function armGateDetachTimer(): Promise<void> {
  const gated = (await db.runs.toArray()).filter((r) => r.state === 'paused:gate');
  for (const run of gated) {
    const existing = await chrome.alarms.get(GATE_DETACH_ALARM + run.id);
    if (!existing) chrome.alarms.create(GATE_DETACH_ALARM + run.id, { delayInMinutes: 3 });
  }
}

export async function handleAlarm(name: string): Promise<void> {
  if (name.startsWith(GATE_DETACH_ALARM)) {
    const runId = name.slice(GATE_DETACH_ALARM.length);
    const run = await db.runs.get(runId);
    if (run?.state === 'paused:gate') await detachForRun(runId, { keepRegistration: true });
  }
}

export async function onDebuggerDetach(tabId: number, reason: DetachReason): Promise<void> {
  const runId = attachedRuns.get(tabId);
  attachedRuns.delete(tabId);
  if (!runId) return;
  const run = await db.runs.get(runId);
  if (!run || isTerminal(run.state)) return;
  // A gate-wait detach (§3.4) is deliberate — don't overwrite the gate state.
  if (run.state === 'paused:gate') return;

  await db.runs.update(runId, { state: 'paused:detached', detachReason: reason });
  await chrome.runtime.sendMessage({ type: 'run:detached', runId, reason }).catch(() => {});
  const where = { task: run.taskTitle, step: run.stepCount };
  await notify(
    msg('notify.paused'),
    reason === 'replaced_with_devtools'
      ? msg('notify.devtools', where)
      : reason === 'target_closed'
        ? msg('notify.tabClosed', where)
        : msg('notify.cancelled', where),
  );
  await refreshBadge();
}

export async function onLoopExited(runId: string): Promise<void> {
  const before = await db.runs.get(runId);
  // A newer loop already owns this run (a conversation was continued while
  // its previous loop wound down) — its debugger must stay attached.
  if (before && before.state !== 'paused:gate' && loopIsLive(before)) {
    await refreshBadge();
    return;
  }
  await detachForRun(runId);
  await armGateDetachTimer();
  const run = await db.runs.get(runId);
  if (run) await notifyIfUnattended(run);
  const carryOn = run?.kind === 'general'
    && !run.archived
    && (run.state === 'complete' || run.state === 'stopped:stuck' || run.state === 'paused:input')
    && (await hasUnreadInstruction(runId));
  if (carryOn && run && !refusalFor(run.activeOrigin ? [run.activeOrigin] : [], await db.runs.toArray(), runId)) {
    await continueConversation(run);
    return;
  }
  await refreshBadge();
}

async function attachDebugger(tabId: number, runId: string): Promise<void> {
  if (attachedRuns.get(tabId) === runId) return;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (err) {
    // SW restarts lose the registry — the debugger may already be attached.
    if (!/already attached/i.test(String(err))) throw err;
  }
  // The page goes on drawing as if it were in front. Without this Chrome stops
  // drawing a tab the user has left, and scrolling it never returns: the run
  // would hang whenever they switch tab or a second run opens. Ends with the
  // debugger.
  await chrome.debugger.sendCommand({ tabId }, 'Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  attachedRuns.set(tabId, runId);
}

async function detachForRun(runId: string, opts: { keepRegistration?: boolean } = {}): Promise<void> {
  const run = await db.runs.get(runId);
  const tabId = run?.tabId;
  if (tabId == null) return;
  if (!opts.keepRegistration) attachedRuns.delete(tabId);
  if (attachedRuns.get(tabId) === runId || !opts.keepRegistration) {
    await chrome.debugger.detach({ tabId }).catch(() => {});
  }
  if (opts.keepRegistration) attachedRuns.delete(tabId);
}

export function isAttachedTab(tabId: number): boolean {
  return attachedRuns.has(tabId);
}

// ---------------------------------------------------------------- badge ---

export async function refreshBadge(): Promise<void> {
  const runs = await db.runs.toArray();
  const tasks = await db.tasks.toArray();
  const live = runs.filter((r) => !isTerminal(r.state));
  const gated = live.filter((r) => r.state === 'paused:gate').length;
  const detached = live.filter((r) => r.state === 'paused:detached').length;
  const asking = live.filter((r) => r.state === 'paused:input' || needsAccount(r)).length;
  const missed = tasks.filter((t) => t.missedReason).length;
  const running = live.filter((r) => r.state === 'running' || r.state === 'planning' || r.state === 'queued').length;

  // UI spec §4.2: count when running, ! when a gate waits, ? for
  // stuck/detached/missed and for a run waiting on an answer, a payment or a
  // sign-in (a scheduled one would otherwise wait unseen). No
  // red: the waiting "!" is the accent blue, everything else navy.
  if (gated > 0) {
    await chrome.action.setBadgeText({ text: '!' });
    await chrome.action.setBadgeBackgroundColor({ color: '#1F5FCC' });
  } else if (detached > 0 || missed > 0 || asking > 0) {
    await chrome.action.setBadgeText({ text: '?' });
    await chrome.action.setBadgeBackgroundColor({ color: '#0B2A4A' });
  } else if (running > 0) {
    await chrome.action.setBadgeText({ text: String(running) });
    await chrome.action.setBadgeBackgroundColor({ color: '#0B2A4A' });
  } else {
    await chrome.action.setBadgeText({ text: '' });
  }
}

// In the language the user chose (the service worker has the shared area of
// every dictionary, src/i18n/notify.ts).
export async function notify(title: Msg, message: Msg): Promise<void> {
  const lang = resolveLanguage(await getSetting<unknown>('ui.language', null));
  const dict = NOTIFY_DICTIONARIES[lang];
  await chrome.notifications.create({
    type: 'basic', iconUrl: 'icon/128.png',
    title: inLanguage(title, dict, lang), message: inLanguage(message, dict, lang),
  }).catch(() => {});
}
