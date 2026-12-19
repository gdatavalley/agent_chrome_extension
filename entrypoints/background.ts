// Service worker entrypoint — thin event router, holds no state (spec §2.1).
// Durable state lives in Dexie; orchestration lives in src/background/*.
import { db, getSetting, setSetting } from '../src/memory/db';
import { encryptText, decryptText } from '../src/shared/crypto';
import { DEFAULT_MODEL, isTerminal } from '../src/shared/types';
import type { KeyRecord, LLMProviderId, Task } from '../src/shared/types';
import { belongsTo } from '../src/memory/paths';
import type { Request, Response } from '../src/shared/messages';
import type { DetachReason } from '../src/shared/types';
import {
  startRun, stopRun, stopAllRuns, resumeRun, resolveGate,
  onDebuggerDetach, onLoopExited, handleAlarm, refreshBadge, notify,
  startGeneral, sendInstruction, deleteConversation,
} from '../src/background/run-controller';
import { ensureOffscreen } from '../src/background/offscreen';
import { syncScheduleAlarms, handleScheduleAlarm, detectMissedSchedules } from '../src/background/scheduler';

export default defineBackground(() => {
  // The action icon opens the Tasks tab, never the panel (UI spec §4.1).
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  // Focus an already-open Tasks tab rather than stacking a new one on every
  // click — repeated clicks used to pile up duplicates, which read as "the
  // icon does nothing" when you were already looking at Tasks.
  chrome.action.onClicked.addListener(() => {
    void (async () => {
      const url = chrome.runtime.getURL('tasks.html');
      // Query broadly and compare: tabs.query match patterns are unreliable
      // here, the same reason permissionPattern() exists in run-controller.
      const open = (await chrome.tabs.query({})).find((t) => t.url?.startsWith(url));
      if (open?.id != null) {
        await chrome.tabs.update(open.id, { active: true });
        if (open.windowId != null) {
          await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
        }
        return;
      }
      await chrome.tabs.create({ url });
    })();
  });

  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
      void chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
    }
    void refreshBadge();
  });

  chrome.runtime.onStartup.addListener(() => {
    void (async () => {
      await syncScheduleAlarms();
      await detectMissedSchedules();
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
    if (alarm.name.startsWith('sched:')) void handleScheduleAlarm(alarm.name);
    else void handleAlarm(alarm.name);
  });

  chrome.runtime.onMessage.addListener((msg: Request & { type: string }, _sender, reply) => {
    void route(msg)
      .then((result) => reply({ ok: true, result } satisfies Response))
      .catch((err) => reply({ ok: false, error: err instanceof Error ? err.message : String(err) } satisfies Response));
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
      const out = await startRun(msg.taskId);
      if (out.error) throw new Error(out.error);
      // Surface the run in the panel (UI §4.1: the panel opens when a run starts).
      // The OPEN itself happens in the calling page, not here: sidePanel.open()
      // requires a user gesture, and the gesture forwarded into the worker dies
      // at the first await — by this line we have awaited Dexie, tabs.create and
      // the offscreen handshake. We only record which run the panel should show.
      await chrome.storage.session.set({ 'panel.currentRunId': out.runId });
      return out;
    }
    case 'general:start': {
      const out = await startGeneral(msg.instruction, msg.readOnly);
      if (out.error) throw new Error(out.error);
      // As with run:start, the calling page opened the panel; record what it shows.
      await chrome.storage.session.set({ 'panel.currentRunId': out.runId });
      return out;
    }
    case 'general:send': {
      const out = await sendInstruction(msg.runId, msg.text);
      if (out.error) throw new Error(out.error);
      return out;
    }
    case 'run:delete': return deleteConversation(msg.runId);
    case 'run:stop': return stopRun(msg.runId);
    case 'run:stopAll': return stopAllRuns();
    case 'run:resume': {
      const out = await resumeRun(msg.runId);
      if (out.error) throw new Error(out.error);
      return out;
    }
    case 'gate:resolve': return resolveGate(msg.gateId, msg.approved);
    case 'run:show-me': {
      // Full element-picker overlay lands with the content-reader work; for
      // now Show me resumes the run so the loop retries with fresh context.
      const out = await resumeRun(msg.runId);
      if (out.error) throw new Error(out.error);
      return out;
    }
    case 'keys:add': return addKey(msg.provider, msg.key, msg.billingEnabledConfirmed);
    case 'keys:test': return testKey(msg.keyId);
    case 'keys:delete': return db.keys.delete(msg.keyId);
    case 'task:save': return db.tasks.put(msg.task);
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
    case 'panel:watch': {
      // Records the target run only — the caller opens the panel (see run:start).
      await chrome.storage.session.set({ 'panel.currentRunId': msg.runId });
      return null;
    }
    case 'dev:report': {
      // Harness hook (dev builds only): forward run telemetry to the local
      // report server. No-ops when the server isn't there.
      await fetch('http://localhost:8899/report', {
        method: 'POST', body: JSON.stringify(msg.payload),
      }).catch(() => {});
      return null;
    }
    case 'dev:command': {
      if (!import.meta.env.DEV) throw new Error('dev commands are dev-build only');
      const cmd = msg.command;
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
        if (out.error) throw new Error(out.error);
        return out;
      }
      if (cmd.kind === 'generalStart' && cmd.instruction) {
        if (cmd.mode) {
          const { setLlmMode } = await import('../src/llm/resolve');
          await setLlmMode(cmd.mode);
        }
        const out = await startGeneral(cmd.instruction, cmd.readOnly ?? false);
        if (out.error) throw new Error(out.error);
        return out;
      }
      if (cmd.kind === 'generalSend' && cmd.text) {
        const runId = cmd.runId ?? (await db.runs.where('kind').equals('general').toArray())
          .sort((a, b) => b.startedAt - a.startedAt)[0]?.id;
        if (!runId) throw new Error('no conversation to send to');
        const out = await sendInstruction(runId, cmd.text);
        if (out.error) throw new Error(out.error);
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
        if (out.error) throw new Error(out.error);
        return { runId: run.id };
      }
      throw new Error(`unknown dev command: ${cmd.kind}`);
    }
    case 'loop:exited': return onLoopExited((msg as unknown as { runId: string }).runId);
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

// The delete confirmation promises the automation's history and remembered
// path go with it — so they do. Live runs are stopped first so no loop keeps
// writing steps for a run that no longer exists. The audit log is kept.
async function deleteAutomation(taskId: string): Promise<null> {
  const task = await db.tasks.get(taskId);
  const runs = await db.runs.where('taskId').equals(taskId).toArray();
  for (const run of runs) if (!isTerminal(run.state)) await stopRun(run.id);
  const runIds = runs.map((r) => r.id);
  await db.transaction('rw', db.runs, db.steps, db.gates, db.tasks, async () => {
    await db.steps.where('runId').anyOf(runIds).delete();
    await db.gates.where('runId').anyOf(runIds).delete();
    await db.runs.bulkDelete(runIds);
    await db.tasks.delete(taskId);
  });
  if (task) await forgetRememberedPaths(task);
  await syncScheduleAlarms();
  await refreshBadge();
  return null;
}

// ---------------------------------------------------------------- keys ---
// §10.5: verify with a real one-token round trip before accepting; encrypt
// with Web Crypto; never render a stored key back (§11).

const PROVIDER_ENDPOINTS: Partial<Record<LLMProviderId, { origin: string; url: string }>> = {
  openai: { origin: 'https://api.openai.com/*', url: 'https://api.openai.com/v1/chat/completions' },
  gemini: { origin: 'https://generativelanguage.googleapis.com/*', url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent' },
};

// Extracts the provider's own message from an error body so a wrong model id
// doesn't masquerade as a bad key.
function providerMessage(body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } };
    if (parsed.error?.message) return parsed.error.message;
  } catch { /* not JSON — fall through to the raw text */ }
  return body.slice(0, 200);
}

// The real one-token round trip (§10.5). Assumes host access is already held.
async function pingProvider(provider: LLMProviderId, key: string, url: string): Promise<void> {
  if (provider !== 'openai') throw new Error(`Verification for ${provider} isn't wired up yet.`);

  // Model id comes from config, never a literal (§7.6) — a deprecated or
  // unavailable model must be fixable in Settings, not in a Web Store review.
  const { model } = await getSetting('model.config', DEFAULT_MODEL);
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }] }),
  });
  if (res.ok) return;

  const detail = providerMessage(await res.text().catch(() => ''));
  if (res.status === 401 || res.status === 403) {
    throw new Error(`The provider rejected that key. ${detail}`.trim());
  }
  if (res.status === 404 || res.status === 400) {
    throw new Error(
      `The provider didn't accept model "${model}". Set one your account can reach in Settings → Models. ${detail}`.trim(),
    );
  }
  throw new Error(`The provider answered ${res.status}. ${detail}`.trim());
}

// Add path. chrome.permissions.request MUST be the first await here: the
// caller's user gesture is forwarded into the service worker synchronously and
// is gone after a single microtask — a settings or Dexie read above this line
// makes the grant fail with "must be called during a user gesture". The check
// runs even for an already-granted origin, so this path always needs a gesture.
async function verifyKeyRoundTrip(provider: LLMProviderId, key: string): Promise<void> {
  const ep = PROVIDER_ENDPOINTS[provider];
  if (!ep) throw new Error(`unknown provider ${provider}`);
  const granted = await chrome.permissions.request({ origins: [ep.origin] });
  if (!granted) throw new Error(`Access to ${ep.origin} was not granted.`);
  await pingProvider(provider, key, ep.url);
}

// Re-test path. Runs after Dexie reads, so it can never satisfy the gesture
// check — it asserts existing access with permissions.contains(), which has no
// gesture requirement, instead of asking for it again.
async function revalidateKey(provider: LLMProviderId, key: string): Promise<void> {
  const ep = PROVIDER_ENDPOINTS[provider];
  if (!ep) throw new Error(`unknown provider ${provider}`);
  const has = await chrome.permissions.contains({ origins: [ep.origin] });
  if (!has) throw new Error(`Access to ${ep.origin} isn't granted. Delete this key and add it again.`);
  await pingProvider(provider, key, ep.url);
}

async function addKey(
  provider: LLMProviderId,
  key: string,
  billingEnabledConfirmed?: boolean,
): Promise<{ keyId: string; label: string }> {
  await verifyKeyRoundTrip(provider, key);
  const { ciphertext, iv } = await encryptText(key);
  const rec: KeyRecord = {
    id: crypto.randomUUID(),
    provider,
    label: `${key.slice(0, 3)}··········${key.slice(-4)}`,
    ciphertext,
    iv,
    billingEnabledConfirmed,
    createdAt: Date.now(),
    lastVerifiedAt: Date.now(),
  };
  await db.keys.put(rec);
  // A verified key that nothing uses is the worst failure mode in the product:
  // llm.mode stays 'mock', so every run completes against providers/mock.ts and
  // reads as a success. Adopt BYOK on the first key — but only from 'mock', so
  // this never overrides a hosted sign-in.
  if ((await getSetting<string>('llm.mode', 'mock')) === 'mock') {
    await setSetting('llm.mode', 'byok');
  }
  return { keyId: rec.id, label: rec.label };
}

async function testKey(keyId: string): Promise<{ verified: boolean }> {
  const rec = await db.keys.get(keyId);
  if (!rec) throw new Error('key not found');
  const key = await decryptText(rec.ciphertext, rec.iv);
  await revalidateKey(rec.provider, key);
  await db.keys.update(keyId, { lastVerifiedAt: Date.now() });
  return { verified: true };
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
