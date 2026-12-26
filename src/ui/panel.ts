// Opening the side panel from an extension page. sidePanel.open() requires a
// user gesture: called from a page it sees Blink transient activation, which
// lasts ~5s and survives awaits; the copy forwarded into the service worker
// dies at the first yield, which is why this cannot live in the background
// router (UI §4.1). Always open the panel BEFORE any slow message.
import { send } from '../shared/messages';
import { refusalFor } from '../shared/concurrency';
import { taskOrigins } from '../shared/origins';
import { tm } from '../i18n/core';
import type { Run, Task } from '../shared/types';

export async function openPanel(): Promise<void> {
  try {
    const win = await chrome.windows.getCurrent();
    if (win.id != null) await chrome.sidePanel.open({ windowId: win.id });
  } catch { /* not fatal — the panel is still reachable from the toolbar */ }
}

// Show an existing run (or conversation) in the panel.
export async function watchRun(runId: string): Promise<void> {
  await openPanel();
  await send({ type: 'panel:watch', runId });
}

// Start an automation and point the panel at it. Returns the refusal, if any.
// `runs` (already loaded by the page) lets an obvious refusal skip opening
// the panel; the service worker re-checks either way. `setup` runs it to
// learn the page and choose the columns again (Collect data).
export async function startAutomation(task: Task, runs?: readonly Run[], opts: { setup?: boolean } = {}): Promise<string | null> {
  if (runs) {
    const refusal = refusalFor(taskOrigins(task), runs);
    if (refusal) return tm(refusal);
  }
  // Open the viewer first: run:start awaits Dexie, tabs.create, the debugger
  // attach and the offscreen handshake, which can outlast the activation.
  await openPanel();
  try {
    const out = await send<{ runId: string }>({ type: 'run:start', taskId: task.id, setup: opts.setup });
    await send({ type: 'panel:watch', runId: out.runId });
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}
