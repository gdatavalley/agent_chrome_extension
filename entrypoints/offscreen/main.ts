// The offscreen document hosts the agent loops (spec §2.2 — the load-bearing
// rule). It holds no Chrome-API ambition beyond messaging and IndexedDB; CDP
// work is proxied through the service worker.
import { db } from '../../src/memory/db';
import { AgentLoop } from '../../src/agent/loop';
import { taskForGeneral } from '../../src/agent/general';
import { claimRunStart, refreshEntitlementSnapshot } from '../../src/llm/entitlement';
import { PausedError, pausedAs } from '../../src/llm/paused';
import { resolveLlm } from '../../src/llm/resolve';
import { redactKeys, redactMsgKeys } from '../../src/llm/redact';
import { msg } from '../../src/i18n/core';
import { UserError, type SwEvent } from '../../src/shared/messages';
import type { BillingTier, Run } from '../../src/shared/types';

const loops = new Map<string, AgentLoop>();

// DEV ONLY — harness reporting. The loop host is guaranteed alive at these
// moments (it just did the work), so reports come from here, not the SW.
async function devReport(runId: string): Promise<void> {
  if (!import.meta.env.DEV) return;
  try {
    const [run, steps, gates] = await Promise.all([
      db.runs.get(runId),
      db.steps.where('runId').equals(runId).sortBy('n'),
      db.gates.where('runId').equals(runId).toArray(),
    ]);
    // Collect data: the table the run wrote to, and how many previews it has.
    const datasetId = run?.collected?.datasetId;
    const dataset = datasetId ? await db.datasets.get(datasetId) : undefined;
    const media = datasetId ? await db.media.where('datasetId').equals(datasetId).count() : 0;
    const task = run?.taskId ? await db.tasks.get(run.taskId) : undefined;
    await fetch('http://localhost:8899/report', {
      method: 'POST',
      body: JSON.stringify({ run, steps, gates, dataset, media, task }),
    });
  } catch { /* harness server not up */ }
}

// One loop per run at a time. A start that arrives while the run's previous
// loop is still winding down (a conversation answered the instant it asked)
// waits for it rather than being dropped or driving the tab twice.
const chains = new Map<string, Promise<void>>();

function startLoop(runId: string, resume: boolean): void {
  const next = (chains.get(runId) ?? Promise.resolve()).then(() => runLoop(runId, resume)).catch(() => {});
  chains.set(runId, next);
  void next.finally(() => {
    if (chains.get(runId) === next) chains.delete(runId);
  });
}

// The service worker sets one of these before every start or resume. Anything
// else means this start is stale (a duplicate click, a run that has ended).
function readyToRun(run: { state: string; error?: string }): boolean {
  if (run.error?.startsWith('no-access:')) return false;
  return run.state === 'queued' || run.state === 'planning' || run.state === 'running';
}

// Before its first step a run needs our server's go-ahead: a credit to start,
// or a licence (or the free run) on the user's own key. Null when the run was
// stopped, or lost its tab, while the server was answering.
async function claimStart(runId: string, mode: BillingTier): Promise<Run | null> {
  const spent = await claimRunStart(mode);
  const run = await db.runs.get(runId);
  if (!run) return null;
  run.claimed = mode;
  run.creditsUsed += spent;
  await db.runs.update(runId, { claimed: run.claimed, creditsUsed: run.creditsUsed });
  return readyToRun(run) ? run : null;
}

async function runLoop(runId: string, resume: boolean): Promise<void> {
  let run = await db.runs.get(runId);
  if (!run || !readyToRun(run)) return;
  const task = run.kind === 'general' ? await taskForGeneral(run) : await db.tasks.get(run.taskId);
  if (!task) return;
  try {
    const llm = await resolveLlm();
    if (run.claimed !== llm.mode) {
      const claimed = await claimStart(runId, llm.mode);
      if (!claimed) return;
      run = claimed;
    }
    const deps = {
      provider: llm.provider,
      model: llm.model,
      mode: llm.mode,
      providerId: llm.providerId,
      onStateChange: (r: Run) => {
        if (r.state.startsWith('paused:') || r.error?.startsWith('no-access:')) {
          void devReport(r.id);
        }
        // The loop stays while it waits for an approval, so nothing else
        // would tell the service worker.
        if (r.state === 'paused:gate') {
          void chrome.runtime.sendMessage({ type: 'run:gated', runId: r.id }).catch(() => {});
        }
      },
    };
    const loop = resume
      ? await AgentLoop.resume(run, task, deps)
      : await AgentLoop.start(run, task, deps);
    loops.set(runId, loop);
    await loop.execute();
  } catch (err) {
    // No credits, no licence, no key or no sign-in parks the run with its
    // checkpoint intact (§3.5) — resumable once the user has sorted it out.
    // A Stop that landed in the meantime stands.
    const now = await db.runs.get(runId);
    if (now && readyToRun(now)) {
      // Stored and shown: a key in an error is never kept, and an error the
      // code didn't expect reads as a plain sentence, not a program's message.
      await db.runs.update(runId, err instanceof PausedError
        ? pausedAs(err)
        : err instanceof UserError
          ? { state: 'stopped:cap', error: redactKeys(err.message), errorMsg: redactMsgKeys(err.msg), endedAt: Date.now() }
          : { state: 'stopped:cap', error: redactKeys(String(err)), errorMsg: msg('error.unexpected'), endedAt: Date.now() });
    }
  } finally {
    loops.delete(runId);
    await devReport(runId);
    // What the run left on the account (nothing to ask when signed out).
    void refreshEntitlementSnapshot().catch(() => {});
    // Housekeeping signal: the SW refreshes the badge and detaches the
    // debugger when the loop is no longer live.
    await chrome.runtime.sendMessage({ type: 'loop:exited', runId }).catch(() => {});
  }
}

chrome.runtime.onMessage.addListener((msg: SwEvent & { type: string }) => {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case 'loop:start':
      startLoop((msg as unknown as { runId: string }).runId, false);
      break;
    case 'run:resume-loop':
      startLoop(msg.runId, true);
      break;
    case 'run:abort':
      loops.get(msg.runId)?.abort();
      break;
    case 'run:detached':
      loops.get(msg.runId)?.noteDetached();
      break;
    case 'gate:resolved':
      loops.get(msg.runId)?.resolveGate(msg.gateId, msg.approved);
      break;
  }
});

console.log('[offscreen] loop host ready');
