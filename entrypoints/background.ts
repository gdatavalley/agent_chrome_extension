// Service worker entrypoint — thin event router, holds no state (spec §2.1).
// Durable state lives in Dexie; orchestration lives in src/background/*.
import { db, getSetting, setSetting } from '../src/memory/db';
import { encryptText, decryptText } from '../src/shared/crypto';
import { isTerminal } from '../src/shared/types';
import { effectiveMode } from '../src/shared/build';
import type { KeyRecord, ProviderId, Task, TaskCollect } from '../src/shared/types';
import { displayOrigin, firstKeySite, taskOrigins } from '../src/shared/origins';
import { isProviderId, PROVIDERS, type ProviderSpec } from '../src/llm/providers';
import { getModelChoice } from '../src/llm/models';
import { chooseKey } from '../src/llm/resolve';
import { hasSession, sealOldSession } from '../src/llm/session';
import { redactKeys } from '../src/llm/redact';
import { CallFailed, ownKeyProblemFor, pingProvider } from '../src/llm/router';
import { automationDatasetId, clearDataset, deleteDatasets } from '../src/collect/store';
import { DEFAULT_COLLECT_LIMITS } from '../src/collect/dedupe';
import { initialColumns } from '../src/collect/recipe';
import { belongsTo } from '../src/memory/paths';
import { failure, UserError, type Request, type Response } from '../src/shared/messages';
import { msg, type Msg } from '../src/i18n/core';
import type { DetachReason } from '../src/shared/types';
import {
  startRun, stopRun, stopAllRuns, resumeRun, resolveGate,
  onDebuggerDetach, onLoopExited, handleAlarm, refreshBadge, notifyIfUnattended,
  startGeneral, sendInstruction, deleteConversation,
  decideColumns, setConversationCollect,
} from '../src/background/run-controller';
import { deleteAccount, eraseThisComputer } from '../src/background/account';
import { signOutHere } from '../src/llm/entitlement';
import { ensureOffscreen } from '../src/background/offscreen';
import { checkSchedules, isScheduleAlarm, startSchedules } from '../src/background/scheduler';

export default defineBackground(() => {
  startSchedules();

  // The action icon opens the Tasks tab, never the panel (UI spec §4.1).
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  // Focus an already-open Tasks tab rather than stacking a new one on every
  // click — repeated clicks used to pile up duplicates, which read as "the
  // icon does nothing" when you were already looking at Tasks.
  const openTasks = async () => {
    const url = chrome.runtime.getURL('tasks.html');
    // Query broadly and compare: tabs.query match patterns are unreliable
    // here, the same reason permissionPattern() exists.
    const open = (await chrome.tabs.query({})).find((t) => t.url?.startsWith(url));
    if (open?.id != null) {
      await chrome.tabs.update(open.id, { active: true });
      if (open.windowId != null) {
        await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
      }
      return;
    }
    await chrome.tabs.create({ url });
  };
  chrome.action.onClicked.addListener(() => void openTasks());
  // Every notification is about a run or an automation, and both are there.
  chrome.notifications.onClicked.addListener((id) => {
    void chrome.notifications.clear(id);
    void openTasks();
  });

  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
      void chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
    }
    void cleanupDrafts();
    void refreshBadge();
    void sealOldSession();
  });

  chrome.runtime.onStartup.addListener(() => {
    void (async () => {
      await sealOldSession();
      await cleanupDrafts();
      await refreshBadge();
    })();
  });

  // Global kill switch (UI spec §4.3) — works whether or not the panel is open.
  chrome.commands.onCommand.addListener((command) => {
    if (command === 'halt-agent') void stopAllRuns();
  });

  // §3.5: involuntary detach is a first-class run state, not an error.
  chrome.debugger.onDetach.addListener((source, reason) => {
    if (source.tabId != null) void onDebuggerDetach(source.tabId, reason as DetachReason);
  });

  chrome.alarms.onAlarm.addListener((alarm) => {
    if (isScheduleAlarm(alarm.name)) void checkSchedules();
    else void handleAlarm(alarm.name);
  });

  chrome.runtime.onMessage.addListener((msg: Request & { type: string }, _sender, reply) => {
    void route(msg)
      .then((result) => reply({ ok: true, result } satisfies Response))
      .catch((err) => reply({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        ...(err instanceof UserError ? { errorMsg: err.msg } : {}),
      } satisfies Response));
    return true; // async reply
  });
});

async function route(msg: Request & { type: string }): Promise<unknown> {
  switch (msg.type) {
    case 'cdp:exec': {
      const res = await chrome.debugger.sendCommand({ tabId: msg.tabId }, msg.method, msg.params ?? {});
      return res ?? {};
    }
    case 'run:start': {
      const out = await startRun(msg.taskId, { setup: msg.setup });
      if (out.error) throw failure(out);
      // Surface the run in the panel (UI §4.1: the panel opens when a run starts).
      // The OPEN itself happens in the calling page, not here: sidePanel.open()
      // requires a user gesture, and the gesture forwarded into the worker dies
      // at the first await — by this line we have awaited Dexie, tabs.create and
      // the offscreen handshake. We only record which run the panel should show.
      await chrome.storage.session.set({ 'panel.currentRunId': out.runId });
      return out;
    }
    case 'general:start': {
      const out = await startGeneral(msg.instruction, msg.readOnly, msg.collect);
      if (out.error) throw failure(out);
      // As with run:start, the calling page opened the panel; record what it shows.
      await chrome.storage.session.set({ 'panel.currentRunId': out.runId });
      return out;
    }
    case 'general:send': {
      const out = await sendInstruction(msg.runId, msg.text);
      if (out.error) throw failure(out);
      return out;
    }
    case 'general:collect': return setConversationCollect(msg.runId, msg.on);
    case 'collect:confirm': return checked(decideColumns(msg.runId, { kind: 'confirm', columns: msg.columns, key: msg.key, maxNew: clampMaxNew(msg.maxNew) }));
    case 'collect:relabel': {
      const decision = msg.hint?.trim()
        ? { kind: 'hint' as const, hint: msg.hint.trim().slice(0, 200) }
        : { kind: 'next' as const };
      return checked(decideColumns(msg.runId, decision));
    }
    case 'collect:cancel': return cancelColumns(msg.runId);
    case 'dataset:clear': return clearDataset(msg.datasetId);
    case 'run:delete': return deleteConversation(msg.runId);
    case 'run:stop': return stopRun(msg.runId);
    case 'run:stopAll': return stopAllRuns();
    case 'run:resume': {
      const out = await resumeRun(msg.runId);
      if (out.error) throw failure(out);
      return out;
    }
    case 'gate:resolve': return resolveGate(msg.gateId, msg.approved);
    case 'run:show-me': {
      // Full element-picker overlay lands with the content-reader work; for
      // now Show me resumes the run so the loop retries with fresh context.
      const out = await resumeRun(msg.runId);
      if (out.error) throw failure(out);
      return out;
    }
    case 'keys:add': return addKey(msg.provider, msg.key, msg.billingEnabledConfirmed);
    case 'keys:test': return testKey(msg.keyId);
    case 'keys:delete': return deleteKey(msg.keyId);
    case 'task:save': return saveTask(msg.task);
    case 'task:draft': return saveDraft(msg.task);
    case 'task:cancelDraft': return cancelDraft(msg.taskId);
    case 'task:delete': return deleteAutomation(msg.taskId);
    case 'memory:forget': {
      const task = await db.tasks.get(msg.taskId);
      return task ? { forgotten: await forgetRememberedPaths(task) } : { forgotten: 0 };
    }
    case 'permissions:request': {
      const granted = await chrome.permissions.request({ origins: [msg.origin] });
      return { granted };
    }
    case 'permissions:revoke': {
      const removed = await chrome.permissions.remove({ origins: [msg.origin] });
      return { removed };
    }
    case 'account:signOut': return signOutHere();
    case 'account:delete': return deleteAccount();
    case 'data:erase': return eraseThisComputer();
    case 'panel:watch': {
      // Records the target run only — the caller opens the panel (see run:start).
      await chrome.storage.session.set({ 'panel.currentRunId': msg.runId });
      return null;
    }
    case 'dev:report': {
      // Harness hook (dev builds only): forward run telemetry to the local
      // report server. No-ops when the server isn't there.
      if (!import.meta.env.DEV) return null;
      await fetch('http://localhost:8899/report', {
        method: 'POST', body: JSON.stringify(msg.payload),
      }).catch(() => {});
      return null;
    }
    case 'dev:command':
      if (import.meta.env.DEV) return devCommand(msg.command);
      throw new Error('dev commands are dev-build only');
    case 'loop:exited': return onLoopExited(msg.runId);
    case 'run:gated': {
      const run = await db.runs.get(msg.runId);
      return run ? notifyIfUnattended(run) : null;
    }
    default:
      throw new Error(`unknown message type: ${(msg as { type: string }).type}`);
  }
}

// ------------------------------------------------------- automations ---

async function forgetRememberedPaths(task: Pick<Task, 'id' | 'title'>): Promise<number> {
  let forgotten = 0;
  await db.transaction('rw', db.pageMemory, async () => {
    await db.pageMemory.toCollection().modify((entry) => {
      const kept = entry.successes.filter((s) => !belongsTo(s, task));
      forgotten += entry.successes.length - kept.length;
      entry.successes = kept;
    });
  });
  return forgotten;
}

async function checked<T extends { error?: string; errorMsg?: Msg }>(p: Promise<T>): Promise<T> {
  const out = await p;
  if (out.error) throw failure(out);
  return out;
}

// The pages where API keys are kept are never an automation's site, and a
// key pasted into its description is never stored.
function checkedTask(task: Task): Task {
  const site = firstKeySite(taskOrigins(task));
  if (site) throw new UserError(msg('error.keySite', { site }));
  return { ...task, title: redactKeys(task.title) };
}

// Saving from Compose. The setup run owns the recipe — it wrote it when the
// columns were confirmed — so keep it rather than whatever Compose had loaded.
// Collect data can only be saved on once its columns are confirmed.
async function saveTask(input: Task): Promise<null> {
  const task = checkedTask(input);
  const existing = await db.tasks.get(task.id);
  const was = existing?.collect;
  let collect: TaskCollect | undefined = task.collect;
  if (collect) {
    collect = {
      ...collect,
      recipe: was?.recipe ?? collect.recipe,
      confirmedAt: was?.confirmedAt ?? collect.confirmedAt,
      ...(was?.attention ? { attention: was.attention } : {}),
    };
    // Save as automation from a conversation: adopt the table it collected.
    if (!collect.recipe) {
      const table = await db.datasets.get(collect.datasetId);
      if (table?.recipe && table.taskId === '') {
        collect = { ...collect, recipe: table.recipe, confirmedAt: Date.now() };
        await db.datasets.update(table.id, { taskId: task.id, title: task.title });
      }
    }
    if (collect.enabled && !collect.confirmedAt) throw new UserError(msg('error.confirmColumnsFirst'));
  } else if (was) {
    // Switched off: stop collecting, keep what was collected.
    collect = { ...was, enabled: false };
  }
  const { draft: _draft, collect: _collect, ...rest } = task;
  const next = { ...existing, ...rest, ...(collect ? { collect } : {}) } as Task;
  // Save is what turns a draft into an automation: the stored record's
  // draft flag must not survive it, or the automation stays hidden, never
  // runs on schedule, and is swept with old drafts a day later.
  delete next.draft;
  if (JSON.stringify(existing?.schedule ?? null) !== JSON.stringify(next.schedule ?? null)) {
    delete next.nextRunAt; // the scheduler works out the new one
    delete next.waiting;
  }
  await db.tasks.put(next);
  await checkSchedules();
  return null;
}

// The picker's "New posts per run, at most": 1 to 500, or the default.
function clampMaxNew(n: number | undefined): number | undefined {
  if (n == null || !Number.isFinite(n)) return undefined;
  return Math.min(500, Math.max(1, Math.round(n)));
}

// Compose's "OK, find the columns". A new automation becomes a draft; a saved
// one is updated in place (its setup run needs the site and wording the user
// has now — Cancel in Edit doesn't undo that).
async function saveDraft(input: Task): Promise<{ taskId: string }> {
  const task = checkedTask(input);
  const existing = await db.tasks.get(task.id);
  const collect: TaskCollect = {
    ...(existing?.collect ?? {}),
    enabled: true,
    datasetId: existing?.collect?.datasetId ?? automationDatasetId(task.id),
    maxNewPerRun: existing?.collect?.maxNewPerRun ?? DEFAULT_COLLECT_LIMITS.maxNew,
  };
  if (existing && !existing.draft) {
    await db.tasks.put({ ...existing, title: task.title, site: task.site, extraSites: task.extraSites, collect });
  } else {
    await db.tasks.put({ ...task, draft: true, collect, createdAt: existing?.createdAt ?? Date.now() });
  }
  return { taskId: task.id };
}

// Compose's Cancel, or the picker's "Cancel setup", on a new automation.
async function cancelDraft(taskId: string): Promise<null> {
  const task = await db.tasks.get(taskId);
  if (task?.draft) return deleteAutomation(taskId);
  const runs = await db.runs.where('taskId').equals(taskId).toArray();
  for (const run of runs) if (run.setup && !isTerminal(run.state)) await stopRun(run.id);
  return null;
}

async function cancelColumns(runId: string): Promise<unknown> {
  const run = await db.runs.get(runId);
  if (!run) return null;
  if (run.kind !== 'general') {
    const task = await db.tasks.get(run.taskId);
    if (task?.draft) return deleteAutomation(task.id);
  }
  return checked(decideColumns(runId, { kind: 'cancel' }));
}

// Drafts nobody saved: Compose was closed mid-setup.
async function cleanupDrafts(): Promise<void> {
  const dayAgo = Date.now() - 24 * 3600 * 1000;
  const stale = (await db.tasks.toArray()).filter((t) => t.draft && t.createdAt < dayAgo);
  for (const t of stale) await deleteAutomation(t.id);
}

// The delete confirmation promises the automation's history, remembered path
// and collected data go with it — so they do. Live runs are stopped first so
// no loop keeps writing steps for a run that no longer exists. The audit log
// is kept.
async function deleteAutomation(taskId: string): Promise<null> {
  const task = await db.tasks.get(taskId);
  const runs = await db.runs.where('taskId').equals(taskId).toArray();
  for (const run of runs) if (!isTerminal(run.state)) await stopRun(run.id);
  const tables = new Set(await db.datasets.where('taskId').equals(taskId).primaryKeys());
  if (task?.collect?.datasetId) tables.add(task.collect.datasetId);
  await deleteDatasets([...tables]);
  const runIds = runs.map((r) => r.id);
  await db.transaction('rw', db.runs, db.steps, db.gates, db.tasks, async () => {
    await db.steps.where('runId').anyOf(runIds).delete();
    await db.gates.where('runId').anyOf(runIds).delete();
    await db.runs.bulkDelete(runIds);
    await db.tasks.delete(taskId);
  });
  if (task) await forgetRememberedPaths(task);
  await checkSchedules();
  await refreshBadge();
  return null;
}

// ---------------------------------------------------------------- keys ---
// §10.5: verify with a real one-token round trip before accepting; encrypt
// with Web Crypto; never render a stored key back (§11). Each provider's
// address and headers come from src/llm/providers.

// The provider knows the key but won't run the model with it.
class ModelRefusedError extends UserError {}

// The real one-token round trip (§10.5). Assumes host access is already held.
// What goes wrong is said in our own words: the provider's message can repeat
// part of the key, so it is never shown.
async function checkKey(spec: ProviderSpec, key: string): Promise<void> {
  // The model chosen for this provider, so a deprecated or unavailable model
  // is fixable in Settings, not in a Web Store review (§7.6).
  const { model } = await getModelChoice(spec.id);
  try {
    await pingProvider(spec, key, model);
  } catch (err) {
    if (!(err instanceof CallFailed)) throw err;
    switch (await ownKeyProblemFor(spec, model, err)) {
      case 'model': throw new ModelRefusedError(msg('error.modelRefused', { model }));
      case 'balance': throw new UserError(msg('error.keyBalance'));
      case 'refused': throw new UserError(msg('error.keyRejected'));
      default:
        if (err.status === 429) throw new UserError(msg('error.call.busy'));
        throw new UserError(msg('error.providerStatus', { status: err.status }));
    }
  }
}

// Add path. chrome.permissions.request MUST be the first await here: the
// caller's user gesture is forwarded into the service worker synchronously and
// is gone after a single microtask — a settings or Dexie read above this line
// makes the grant fail with "must be called during a user gesture". The check
// runs even for an already-granted origin, so this path always needs a gesture.
async function verifyKeyRoundTrip(spec: ProviderSpec, key: string): Promise<void> {
  const granted = await chrome.permissions.request({ origins: [spec.origin] });
  if (!granted) throw new UserError(msg('error.accessRefused', { site: displayOrigin(spec.origin) }));
  await checkKey(spec, key);
}

// Re-test path. Runs after Dexie reads, so it can never satisfy the gesture
// check — it asserts existing access with permissions.contains(), which has no
// gesture requirement, instead of asking for it again.
async function revalidateKey(spec: ProviderSpec, key: string): Promise<void> {
  const has = await chrome.permissions.contains({ origins: [spec.origin] });
  if (!has) throw new UserError(msg('error.accessMissing', { site: displayOrigin(spec.origin) }));
  await checkKey(spec, key);
}

async function addKey(
  provider: ProviderId,
  key: string,
  billingEnabledConfirmed?: boolean,
): Promise<{ keyId: string; label: string }> {
  // Checked before anything awaits, so the permission request below still
  // has the click (see verifyKeyRoundTrip).
  if (!isProviderId(provider)) throw new Error('unknown provider');
  key = key.trim();
  const spec = PROVIDERS[provider];
  // Google trains on what free keys send it: such a key is taken only once
  // the user says billing is on. The pages ask; this holds whoever sends.
  if (spec.billingConfirm && billingEnabledConfirmed !== true) throw new UserError(msg('error.billingNotConfirmed'));
  // A key that works, on an account without the chosen model, is kept as
  // unverified: Settings › Models only opens once there is a key.
  const refused = await verifyKeyRoundTrip(spec, key).then(() => null, (err: unknown) => {
    if (err instanceof ModelRefusedError) return err;
    throw err;
  });
  const { ciphertext, iv } = await encryptText(key);
  const label = `${key.slice(0, 3)}··········${key.slice(-4)}`;
  // Adding the same key again, after choosing another model, updates its row.
  const known = (await db.keys.toArray()).find((k) => k.provider === provider && k.label === label);
  const rec: KeyRecord = {
    id: known?.id ?? crypto.randomUUID(),
    provider,
    label,
    ciphertext,
    iv,
    ...(spec.billingConfirm ? { billingEnabledConfirmed: true } : {}),
    createdAt: Date.now(),
    ...(refused ? {} : { lastVerifiedAt: Date.now() }),
  };
  await db.keys.put(rec);
  // The key just added is the one the agent uses.
  await chooseKey(rec.id);
  // A working key that nothing uses is the worst failure mode in the product.
  // Adopt BYOK on the first key unless the user has credits to run on, so
  // this never overrides a hosted sign-in that works.
  const current = effectiveMode(await getSetting<string | null>('llm.mode', null));
  const hasCredits = (await hasSession())
    && (await getSetting<number | null>('entitlement.creditsRemaining', null) ?? 1) > 0;
  if (current === 'mock' || (current === 'hosted' && !hasCredits)) {
    await setSetting('llm.mode', 'byok');
  }
  if (refused) throw refused;
  return { keyId: rec.id, label: rec.label };
}

async function testKey(keyId: string): Promise<{ verified: boolean }> {
  const rec = await db.keys.get(keyId);
  if (!rec || !isProviderId(rec.provider)) throw new Error('key not found');
  const key = await decryptText(rec.ciphertext, rec.iv);
  await revalidateKey(PROVIDERS[rec.provider], key);
  await db.keys.update(keyId, { lastVerifiedAt: Date.now() });
  return { verified: true };
}

// Deleting a provider's last key also gives back access to its address:
// nothing needs it any more.
async function deleteKey(keyId: string): Promise<null> {
  const rec = await db.keys.get(keyId);
  await db.keys.delete(keyId);
  if (rec && isProviderId(rec.provider)) {
    const others = await db.keys.filter((k) => k.provider === rec.provider).count();
    if (others === 0) await chrome.permissions.remove({ origins: [PROVIDERS[rec.provider].origin] }).catch(() => false);
  }
  if (await getSetting<string | null>('llm.keyId', null) === keyId) await setSetting('llm.keyId', null);
  return null;
}

// Re-sync badge whenever runs change underneath us (SW restarts lose nothing
// — Dexie is the source of truth). Hooks fire inside Dexie's transaction, so
// the actual read is deferred — doing async DB work inside a hook callback
// kills the transaction (DexieError).
let badgeTimer: ReturnType<typeof setTimeout> | undefined;
const scheduleBadgeRefresh = () => {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => void refreshBadge(), 50);
};
db.runs.hook('creating', scheduleBadgeRefresh);
db.runs.hook('updating', scheduleBadgeRefresh);
db.runs.hook('deleting', scheduleBadgeRefresh);


// The E2E harness commands. Dev builds only: production builds replace
// import.meta.env.DEV with false, so the call below is dropped and this
// function, which nothing else references, is left out of the bundle.
async function devCommand(cmd: Extract<Request, { type: 'dev:command' }>['command']): Promise<unknown> {
  if (cmd.kind === 'start' && cmd.task) {
    const task = {
      id: crypto.randomUUID(),
      allowNewTabs: false, allowOffOrigin: false, allowIframes: true,
      schedule: null, createdAt: Date.now(), maxSteps: 25,
      readOnly: true, ...cmd.task,
    } as import('../src/shared/types').Task;
    await db.tasks.put(task);
    if (cmd.mode) {
      const { setLlmMode } = await import('../src/llm/resolve');
      await setLlmMode(cmd.mode as 'mock' | 'byok' | 'hosted');
    }
    const out = await startRun(task.id);
    if (out.error) throw failure(out);
    return out;
  }
  if (cmd.kind === 'collectSetup' && cmd.task) {
    // Compose's "OK, find the columns": a draft, then its setup run.
    const task = {
      id: crypto.randomUUID(),
      allowNewTabs: false, allowOffOrigin: false, allowIframes: true,
      schedule: null, createdAt: Date.now(), maxSteps: 25,
      readOnly: true, ...cmd.task,
    } as Task;
    if (cmd.mode) {
      const { setLlmMode } = await import('../src/llm/resolve');
      await setLlmMode(cmd.mode);
    }
    await saveDraft(task);
    const out = await startRun(task.id, { setup: true });
    if (out.error) throw failure(out);
    return { ...out, taskId: task.id };
  }
  if (cmd.kind === 'collectConfirm') {
    // The picker's Confirm, with the columns it starts with ticked.
    const runs = await db.runs.toArray();
    const run = cmd.runId ? runs.find((r) => r.id === cmd.runId)
      : runs.filter((r) => r.state === 'paused:input').sort((a, b) => b.startedAt - a.startedAt)[0];
    if (!run) throw new Error('no run waiting on the column picker');
    const step = (await db.steps.where('runId').equals(run.id).filter((s) => s.kind === 'columns').toArray())
      .sort((a, b) => a.id! - b.id!).pop();
    if (!step?.picker) throw new Error('no column picker on that run');
    const cand = step.picker.candidates[step.picker.index]!;
    const columns = cmd.columns ?? initialColumns(cand, step.picker.labels)
      .filter((c) => c.keep).map(({ field, name }) => ({ field, name }));
    await checked(decideColumns(run.id, { kind: 'confirm', columns, key: step.picker.labels?.key }));
    return { runId: run.id, columns: columns.length };
  }
  if (cmd.kind === 'collectRun') {
    // A later run of a collecting automation: Save, then ▶ (or the schedule).
    const tasks = await db.tasks.toArray();
    const task = cmd.taskId ? tasks.find((t) => t.id === cmd.taskId)
      : tasks.filter((t) => t.collect?.recipe).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!task) throw new Error('no collecting automation');
    if (cmd.task) await db.tasks.update(task.id, cmd.task as Partial<Task>);
    if (task.draft) await saveTask({ ...task, ...(cmd.task as Partial<Task>), draft: false });
    const out = await startRun(task.id, { scheduled: !!cmd.readOnly, readOnly: cmd.readOnly });
    if (out.error) throw failure(out);
    return out;
  }
  if (cmd.kind === 'saveTask' && cmd.task) {
    // Compose's Save, e.g. "Save as automation" from a conversation's table.
    await saveTask(cmd.task as unknown as Task);
    const task = await db.tasks.get(String(cmd.task.id));
    const table = task?.collect ? await db.datasets.get(task.collect.datasetId) : undefined;
    return { task, table };
  }
  if (cmd.kind === 'setSetting' && cmd.setting) {
    await setSetting(cmd.setting, cmd.value);
    return null;
  }
  if (cmd.kind === 'generalStart' && cmd.instruction) {
    if (cmd.mode) {
      const { setLlmMode } = await import('../src/llm/resolve');
      await setLlmMode(cmd.mode);
    }
    const out = await startGeneral(cmd.instruction, cmd.readOnly ?? false, cmd.collect ?? false);
    if (out.error) throw failure(out);
    return out;
  }
  if (cmd.kind === 'generalSend' && cmd.text) {
    const runId = cmd.runId ?? (await db.runs.where('kind').equals('general').toArray())
      .sort((a, b) => b.startedAt - a.startedAt)[0]?.id;
    if (!runId) throw new Error('no conversation to send to');
    const out = await sendInstruction(runId, cmd.text);
    if (out.error) throw failure(out);
    return { runId };
  }
  if (cmd.kind === 'approveGates') {
    const pending = await db.gates.where('status').equals('pending').toArray();
    for (const g of pending) await resolveGate(g.id, true);
    return { approved: pending.length };
  }
  if (cmd.kind === 'stopAll') return stopAllRuns();
  if (cmd.kind === 'hostedSignin') {
    const worker = 'http://localhost:8787';
    const d = await (await fetch(`${worker}/auth/device`, { method: 'POST' })).json();
    await fetch(`${worker}/test/confirm`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user_code: d.user_code }),
    });
    const t = await (await fetch(`${worker}/auth/device/token`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ device_code: d.device_code }),
    })).json();
    const { storeTokenPair, refreshEntitlementSnapshot } = await import('../src/llm/entitlement');
    await storeTokenPair(t);
    await refreshEntitlementSnapshot();
    const { setLlmMode } = await import('../src/llm/resolve');
    await setLlmMode('hosted');
    const me = await (await fetch(`${worker}/v1/me`, {
      headers: { authorization: `Bearer ${t.access_token}` },
    })).json();
    return { userId: me.user_id, credits: me.credits_remaining };
  }
  if (cmd.kind === 'resumeLatest') {
    const runs = await db.runs.toArray();
    const run = runs
      .filter((r) => r.state.startsWith('paused:'))
      .sort((a, b) => b.startedAt - a.startedAt)[0];
    if (!run) throw new Error('no paused run to resume');
    const out = await resumeRun(run.id);
    if (out.error) throw failure(out);
    return { runId: run.id };
  }
  throw new Error(`unknown dev command: ${cmd.kind}`);
}
// ---------------------------------------------------------------------------
// DEV ONLY — E2E harness wiring lives in the offscreen loop host (reporting)
// and the dev:command message case above (commands). The SW deliberately does
// NOT poll: MV3 kills it at ~30s idle and timers die with it.
// The harness may also invoke commands directly in this context — a
// runtime.sendMessage from the SW never loops back to its own listener.
if (import.meta.env.DEV) {
  (globalThis as Record<string, unknown>).__devCommand = (command: unknown) =>
    route({ type: 'dev:command', command: command as never });
}
