// Concurrency bounds (spec §3.4): at most 3 live runs, and never two live runs
// on the same site — they share a cookie jar and make each other's element
// index stale. Pure, so the rules are unit-tested rather than re-derived inline.
import { displayOrigin, originKey } from './origins';
import { isTerminal, type Run } from './types';
import { msg, type Msg } from '../i18n/core';

export const MAX_CONCURRENT = 3;

// Does this run occupy one of the slots? Finished runs don't, a conversation
// waiting on the user's answer doesn't (its loop has exited and the debugger
// is released), and a run parked on the Blocked screen doesn't (it never
// opened a tab). Everything else — working, gated, detached, out of credits —
// does, because it can resume without asking for a new slot.
export function holdsSlot(run: Run): boolean {
  if (isTerminal(run.state)) return false;
  if (run.state === 'paused:input') return false;
  if (run.state === 'queued' && run.error?.startsWith('no-access:')) return false;
  return true;
}

// The origins a run keeps to itself while it holds a slot. An automation locks
// every site it may use; a general conversation may use every approved site,
// so locking them all would block every automation — it locks only the site
// its tab is on.
export function lockedOrigins(run: Run): string[] {
  if (!holdsSlot(run)) return [];
  if (run.kind === 'general') return run.activeOrigin ? [run.activeOrigin] : [];
  return run.origins;
}

// The first other live run that has any of `origins` locked, and the origin
// they collide on. Compared by scheme + host: ports share cookies.
export function findConflict(
  origins: readonly string[],
  runs: readonly Run[],
  exceptRunId?: string,
): { run: Run; origin: string } | undefined {
  const wanted = new Set(origins.map(originKey).filter((k): k is string => k != null));
  if (wanted.size === 0) return undefined;
  for (const run of runs) {
    if (run.id === exceptRunId) continue;
    const origin = lockedOrigins(run).find((o) => {
      const k = originKey(o);
      return k != null && wanted.has(k);
    });
    if (origin) return { run, origin };
  }
  return undefined;
}

export function slotsInUse(runs: readonly Run[], exceptRunId?: string): number {
  return runs.filter((r) => r.id !== exceptRunId && holdsSlot(r)).length;
}

// The user-facing refusal for putting a run on `origins` (a Msg, so each
// page shows it in its own language), or null when it may go ahead. The service worker enforces it; pages call it first so a refused
// start doesn't open the side panel on some other run.
export function refusalFor(
  origins: readonly string[],
  runs: readonly Run[],
  exceptRunId?: string,
): Msg | null {
  if (slotsInUse(runs, exceptRunId) >= MAX_CONCURRENT) {
    return msg('error.full', { max: MAX_CONCURRENT });
  }
  const clash = findConflict(origins, runs, exceptRunId);
  if (clash) {
    return msg('error.siteInUse', { site: displayOrigin(clash.origin), task: clash.run.taskTitle });
  }
  return null;
}
