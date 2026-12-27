// Scheduling (spec §5.5). Each automation stores the next time it is due
// (Task.nextRunAt). That is the truth; a Chrome alarm only wakes the service
// worker near that time. Alarms go off late after sleep or a restart, and are
// dropped when the extension updates, so every wake-up settles all schedules
// against the clock: start what is due now, mark as missed what is long past,
// set the alarms again.
//
// Runs only happen while Chrome is open. A silently missed one is worse than
// no schedule, so each is listed with its reason. Scheduled runs are forced
// read-only: nobody is watching to answer a confirm gate.
import { db } from '../memory/db';
import { endInterruptedRuns, startRun, notify, refreshBadge } from './run-controller';
import { inEnglish, msg, plural, type Msg } from '../i18n/core';
import { fail } from '../shared/messages';
import { redactKeys } from '../llm/redact';
import { isWaitingOnUser } from '../shared/run-stats';
import { nextOccurrence } from '../shared/schedule';
import { isTerminal, type Task } from '../shared/types';

const SCHEDULE_ALARM = 'sched:';
const MINUTE = 60_000;
/** Later than this and the moment has passed: the run is missed, not started. */
const LATE_MS = 5 * MINUTE;
/** How long a due run waits while its site or every slot is in use. */
const WAIT_MS = 60 * MINUTE;
/** Missed runs listed one by one after a long time away. */
const MAX_LISTED = 30;

export const isScheduleAlarm = (name: string): boolean => name.startsWith(SCHEDULE_ALARM);

// One at a time: an alarm, a start-up and a save can all ask at once, and a
// run must not start twice.
let last: Promise<void> = Promise.resolve();
export function checkSchedules(): Promise<void> {
  const next = last.then(settle);
  last = next.catch(() => {});
  return next;
}

// Every time the service worker starts, not only when Chrome does: this is
// also how schedules come back after an update, which drops the alarms.
export function startSchedules(): void {
  last = endInterruptedRuns().catch(() => {});
  void checkSchedules();
}

async function settle(): Promise<void> {
  let missed = 0;
  for (const { id } of await scheduled()) {
    // Read again: starting the one before took a while.
    const task = await db.tasks.get(id);
    if (!task?.schedule || task.draft) continue;
    const now = Date.now();
    if (task.nextRunAt == null) {
      await db.tasks.update(id, { nextRunAt: nextOccurrence(task.schedule, now) ?? undefined });
    } else if (task.nextRunAt <= now && !(await runDue(task, task.nextRunAt, now))) {
      missed += 1;
    }
  }
  await setAlarms();
  if (missed > 0) {
    await notify(msg('notify.missed'), plural('notify.missedBody', missed));
    await refreshBadge();
  }
}

// Drafts (an automation still in Compose) have no schedule yet.
async function scheduled(): Promise<Task[]> {
  return (await db.tasks.toArray()).filter((t) => t.schedule && !t.draft);
}

async function setAlarms(): Promise<void> {
  const wanted = new Map<string, number>();
  for (const t of await scheduled()) {
    const when = t.waiting ? Date.now() + MINUTE : t.nextRunAt;
    if (when != null) wanted.set(SCHEDULE_ALARM + t.id, when);
  }
  for (const alarm of await chrome.alarms.getAll()) {
    if (isScheduleAlarm(alarm.name) && !wanted.has(alarm.name)) await chrome.alarms.clear(alarm.name);
  }
  for (const [name, when] of wanted) await chrome.alarms.create(name, { when });
}

// False when Chrome was closed, or the computer asleep, at the time.
async function runDue(task: Task, dueAt: number, now: number): Promise<boolean> {
  // Every time that has passed since, the latest last.
  const times = [dueAt];
  for (let at = nextOccurrence(task.schedule!, dueAt); at != null && at <= now; at = nextOccurrence(task.schedule!, at)) {
    times.push(at);
  }
  // Move on before starting: whatever happens next, this time isn't due twice.
  await db.tasks.update(task.id, { nextRunAt: nextOccurrence(task.schedule!, now) ?? undefined, waiting: undefined });

  const latest = times[times.length - 1]!;
  const inTime = now - latest <= LATE_MS + (task.waiting ? WAIT_MS : 0);
  const past = inTime ? times.slice(0, -1) : times;
  for (const at of past.slice(-MAX_LISTED)) await recordMissed(task, at, msg('missed.chromeClosed'));
  if (inTime) await start(task, latest);
  return inTime;
}

async function start(task: Task, dueAt: number): Promise<void> {
  const tell = (reason: Msg) =>
    notify(msg('notify.scheduleFailed'), msg('notify.scheduleFailedBody', { task: task.title, error: reason }));
  const refuse = async (reason: Msg) => {
    await recordMissed(task, dueAt, reason);
    await tell(reason);
    await refreshBadge();
  };
  // Nobody is there to confirm the columns.
  if (task.collect?.enabled && !task.collect.recipe) return refuse(msg('missed.notConfirmed'));
  // Don't pile runs up behind one that waits for an approval, a payment, a
  // sign-in or site access.
  const earlier = (await db.runs.where('taskId').equals(task.id).toArray()).filter((r) => !isTerminal(r.state));
  if (earlier.some(isWaitingOnUser)) return refuse(msg('missed.stillWaiting'));

  // Forced read-only (§5.5) for this run only — the automation's own setting
  // is left as the user saved it for manual runs.
  const out: Awaited<ReturnType<typeof startRun>> = await startRun(task.id, { scheduled: true, readOnly: true })
    .catch((err: unknown) => fail(msg('error.startFailed', { detail: redactKeys(String(err)) })));
  const reason = out.errorMsg;
  if (!reason) return;
  if (out.runId) return tell(reason); // it began, so the history has the run itself
  // Another run is on the same site, or all slots are taken: try again in a
  // minute. Two automations set to 09:00 on one site run one after the other.
  if ((reason.key === 'error.siteInUse' || reason.key === 'error.full') && Date.now() - dueAt < WAIT_MS) {
    await db.tasks.update(task.id, { nextRunAt: dueAt, waiting: true });
    return;
  }
  await refuse(reason);
}

// The run history lists each one in place of the run that never happened; the
// automation's card shows the latest until it runs again.
async function recordMissed(task: Task, at: number, reason: Msg): Promise<void> {
  const summary = inEnglish(reason);
  await db.audit.add({
    ts: Date.now(), taskId: task.id, type: 'schedule:missed', summary, meta: { scheduledFor: at, reason },
  });
  await db.tasks.update(task.id, { missedReason: summary, missedMsg: reason });
}
