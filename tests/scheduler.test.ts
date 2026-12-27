// Schedules: when an automation is next due, and what each wake-up does about
// it. That a real alarm in a real Chrome starts a real run is checked by the
// "scheduled" scenario of scripts/run-e2e.mjs.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Run, Task } from '../src/shared/types';

interface Missed { taskId: string; summary: string; meta: { scheduledFor: number } }

const h = vi.hoisted(() => ({
  tasks: new Map<string, unknown>(),
  runs: [] as unknown[],
  audit: [] as unknown[],
  alarms: new Map<string, number>(),
  started: [] as string[],
  told: [] as string[],
  startRun: async (_id: string): Promise<unknown> => ({ runId: 'r' }),
}));
vi.mock('../src/memory/db', () => ({
  db: {
    tasks: {
      toArray: async () => [...h.tasks.values()].map((t) => ({ ...(t as object) })),
      get: async (id: string) => (h.tasks.has(id) ? { ...(h.tasks.get(id) as object) } : undefined),
      update: async (id: string, change: object) => { h.tasks.set(id, { ...(h.tasks.get(id) as object), ...change }); },
    },
    runs: { where: () => ({ equals: (id: string) => ({ toArray: async () => h.runs.filter((r) => (r as Run).taskId === id) }) }) },
    audit: { add: async (row: unknown) => { h.audit.push(row); } },
  },
}));
vi.mock('../src/background/run-controller', () => ({
  startRun: async (id: string, opts: unknown) => {
    h.started.push(id);
    expect(opts).toEqual({ scheduled: true, readOnly: true });
    return h.startRun(id);
  },
  endInterruptedRuns: async () => { h.told.push('ended interrupted runs'); },
  notify: async (title: { key: string }) => { h.told.push(title.key); },
  refreshBadge: async () => {},
}));

import { checkSchedules, startSchedules } from '../src/background/scheduler';
import { msg } from '../src/i18n/core';
import { fail } from '../src/shared/messages';
import { nextOccurrence } from '../src/shared/schedule';

const MINUTE = 60_000;
const at = (day: number, h = 0, m = 0) => new Date(2026, 11, day, h, m).getTime(); // December 2026; the 28th is a Monday
const everyDay = [0, 1, 2, 3, 4, 5, 6];
const add = (id: string, more: Partial<Task> = {}) => h.tasks.set(id, {
  id, title: id, site: `https://${id}.test`, readOnly: false, maxSteps: 50, createdAt: 0, schedule: { days: everyDay, time: '09:00' }, ...more,
});
const task = (id: string) => h.tasks.get(id) as Task;
const missed = () => (h.audit as Missed[]).map((e) => [e.taskId, e.summary, e.meta.scheduledFor]);
const inUse = () => fail(msg('error.siteInUse', { site: 'x', task: 'y' }));
const CLOSED = 'Chrome closed or computer asleep';

beforeEach(() => {
  h.tasks.clear();
  h.alarms.clear();
  h.runs.length = h.audit.length = h.started.length = h.told.length = 0;
  h.startRun = async () => ({ runId: 'r' });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(28, 8));
  vi.stubGlobal('chrome', {
    alarms: {
      getAll: async () => [...h.alarms].map(([name, scheduledTime]) => ({ name, scheduledTime })),
      clear: async (name: string) => h.alarms.delete(name),
      // Chrome refuses anything it doesn't know, which is how no alarm was ever set.
      create: async (name: string, info: object) => {
        if (Object.keys(info).join() !== 'when') throw new TypeError(`Unexpected property in ${JSON.stringify(info)}`);
        h.alarms.set(name, (info as { when: number }).when);
      },
    },
  });
});

describe('the next time a schedule is due', () => {
  it('is later today, or the next day that is ticked', () => {
    expect(nextOccurrence({ days: [1], time: '09:00' }, at(28, 8))).toBe(at(28, 9));
    expect(nextOccurrence({ days: [1], time: '09:00' }, at(28, 9))).toBe(at(35, 9));
    expect(nextOccurrence({ days: [1, 3], time: '09:30' }, at(28, 10))).toBe(at(30, 9, 30));
    expect(nextOccurrence({ days: [0], time: '00:00' }, at(28, 8))).toBe(at(34));
    expect(nextOccurrence({ days: [], time: '09:00' }, at(28, 8))).toBeNull();
  });

  it('keeps its clock time across a year of days, clock changes included', () => {
    let t = at(1);
    for (let i = 0; i < 366; i++) {
      const next = nextOccurrence({ days: everyDay, time: '09:00' }, t)!;
      expect([new Date(next).getHours(), new Date(next).getMinutes()]).toEqual([9, 0]);
      expect(next - t).toBeLessThanOrEqual(25 * 60 * MINUTE);
      t = next;
    }
  });
});

describe('each wake-up', () => {
  it('sets one alarm per scheduled automation, and removes the others', async () => {
    add('a');
    add('b', { schedule: null });
    add('c', { draft: true });
    h.alarms.set('sched:gone', 1);
    h.alarms.set('gate-detach:r1', 2);
    await checkSchedules();
    expect(Object.fromEntries(h.alarms)).toEqual({ 'sched:a': at(28, 9), 'gate-detach:r1': 2 });
    expect(task('a').nextRunAt).toBe(at(28, 9));
    expect(h.started).toEqual([]);
  });

  it('starts what is due, once, and moves on to the next time', async () => {
    add('a');
    await checkSchedules();
    vi.setSystemTime(at(28, 9) + 400);
    await Promise.all([checkSchedules(), checkSchedules(), checkSchedules()]);
    expect(h.started).toEqual(['a']);
    expect(h.alarms.get('sched:a')).toBe(at(29, 9));
    expect(missed()).toEqual([]);
  });

  it('leaves the automation’s own read-only setting alone', async () => {
    add('a', { nextRunAt: at(28, 8) });
    await checkSchedules();
    expect(h.started).toEqual(['a']);
    expect(task('a').readOnly).toBe(false);
  });

  it('lists every time that passed while Chrome was closed, and says so once', async () => {
    add('a', { nextRunAt: at(25, 9) });
    add('b', { nextRunAt: at(27, 9) });
    startSchedules();
    await checkSchedules();
    expect(h.started).toEqual([]);
    expect(missed()).toEqual([
      ['a', CLOSED, at(25, 9)], ['a', CLOSED, at(26, 9)], ['a', CLOSED, at(27, 9)], ['b', CLOSED, at(27, 9)],
    ]);
    expect(h.told).toEqual(['ended interrupted runs', 'notify.missed']);
    expect(task('a')).toMatchObject({ nextRunAt: at(28, 9), missedReason: CLOSED, missedMsg: { key: 'missed.chromeClosed' } });
  });

  it('still starts one that is a few minutes late', async () => {
    add('a', { nextRunAt: at(27, 9) });
    vi.setSystemTime(at(28, 9, 4));
    await checkSchedules();
    expect(h.started).toEqual(['a']);
    expect(missed()).toEqual([['a', CLOSED, at(27, 9)]]);
  });

  it('lists no more than 30 after a long time away', async () => {
    add('a', { nextRunAt: new Date(2026, 5, 1, 9).getTime() });
    await checkSchedules();
    expect(h.audit).toHaveLength(30);
    expect(missed().at(-1)![2]).toBe(at(27, 9));
  });
});

describe('a due run that can’t start', () => {
  it('waits for its site, then runs', async () => {
    add('a', { nextRunAt: at(28, 9) });
    vi.setSystemTime(at(28, 9));
    h.startRun = async () => inUse();
    await checkSchedules();
    expect(task('a')).toMatchObject({ waiting: true, nextRunAt: at(28, 9) });
    expect(h.alarms.get('sched:a')).toBe(at(28, 9, 1));
    vi.setSystemTime(at(28, 9, 20));
    h.startRun = async () => ({ runId: 'r' });
    await checkSchedules();
    expect(h.started).toEqual(['a', 'a']);
    expect(task('a').waiting).toBeUndefined();
    expect(h.alarms.get('sched:a')).toBe(at(29, 9));
    expect([missed(), h.told]).toEqual([[], []]);
  });

  it('gives up after an hour, with the real reason', async () => {
    add('a', { nextRunAt: at(28, 9), waiting: true });
    vi.setSystemTime(at(28, 10) + 5);
    h.startRun = async () => inUse();
    await checkSchedules();
    expect(missed()).toEqual([['a', 'x is in use by "y" — one run per site at a time.', at(28, 9)]]);
    expect(h.told).toEqual(['notify.scheduleFailed']);
    expect(h.alarms.get('sched:a')).toBe(at(29, 9));
  });

  it('doesn’t pile up behind one that waits for the user', async () => {
    add('a', { nextRunAt: at(28, 8) });
    for (const run of [{ state: 'paused:gate' }, { state: 'paused:credits' }, { state: 'queued', error: 'no-access:https://a.test/*' }]) {
      h.runs.splice(0, 1, { taskId: 'a', ...run });
      h.tasks.set('a', { ...task('a'), nextRunAt: at(28, 8) });
      await checkSchedules();
    }
    expect(h.started).toEqual([]);
    expect(missed().map((m) => m[1])).toEqual(Array(3).fill('The last run is still waiting for you'));
  });

  it('says when the columns were never confirmed', async () => {
    add('a', { nextRunAt: at(28, 8), collect: { enabled: true, datasetId: 'd', maxNewPerRun: 5 } });
    await checkSchedules();
    expect(h.started).toEqual([]);
    expect(missed()[0]![1]).toBe("The columns aren't confirmed yet");
  });

  it('reports one that broke off as a run, not as missed, and goes on to the next', async () => {
    add('a', { nextRunAt: at(28, 8) });
    add('b', { nextRunAt: at(28, 8) });
    add('c', { nextRunAt: at(28, 8) });
    h.startRun = async (id) => {
      if (id === 'a') return { runId: 'r', ...fail(msg('error.noTabRun')) };
      if (id === 'b') throw new Error('disk full');
      return { runId: 'r' };
    };
    await checkSchedules();
    expect(h.started).toEqual(['a', 'b', 'c']);
    expect(missed()).toEqual([['b', 'The run couldn’t start: Error: disk full', at(28, 8)]]);
    expect(h.told).toEqual(['notify.scheduleFailed', 'notify.scheduleFailed']);
  });
});
