import { describe, it, expect } from 'vitest';
import { findConflict, holdsSlot, lockedOrigins, slotsInUse } from '../src/shared/concurrency';
import type { Run } from '../src/shared/types';

let seq = 0;
function run(over: Partial<Run>): Run {
  seq += 1;
  return {
    id: `r${seq}`, kind: 'automation', taskId: 't', taskTitle: `Run ${seq}`,
    state: 'running', origins: ['https://acme.com'], readOnly: true,
    maxSteps: 50, stepCount: 0, creditsUsed: 0, tier: 2, scheduled: false,
    startedAt: 0, ...over,
  };
}

describe('holdsSlot (§3.4: at most 3 live runs)', () => {
  it('working, gated, detached and out-of-credit runs hold a slot', () => {
    for (const state of ['queued', 'planning', 'running', 'paused:gate', 'paused:detached', 'paused:credits', 'paused:auth'] as const) {
      expect(holdsSlot(run({ state }))).toBe(true);
    }
  });

  it('finished runs, conversations waiting on an answer, and Blocked runs do not', () => {
    for (const state of ['complete', 'stopped:user', 'stopped:stuck', 'stopped:cap', 'paused:input'] as const) {
      expect(holdsSlot(run({ state }))).toBe(false);
    }
    expect(holdsSlot(run({ state: 'queued', error: 'no-access:https://acme.com/*' }))).toBe(false);
  });

  it('counts slots excluding the run being resumed', () => {
    const runs = [run({}), run({}), run({ state: 'paused:input', kind: 'general' }), run({ state: 'complete' })];
    expect(slotsInUse(runs)).toBe(2);
    expect(slotsInUse(runs, runs[0]!.id)).toBe(1);
  });
});

describe('lockedOrigins', () => {
  it('an automation locks every site it may use', () => {
    expect(lockedOrigins(run({ origins: ['https://acme.com', 'https://northgate.io'] })))
      .toEqual(['https://acme.com', 'https://northgate.io']);
  });

  it('a conversation locks only the site its tab is on', () => {
    const general = run({ kind: 'general', origins: ['https://acme.com', 'https://northgate.io'], activeOrigin: 'https://northgate.io' });
    expect(lockedOrigins(general)).toEqual(['https://northgate.io']);
    expect(lockedOrigins({ ...general, activeOrigin: undefined })).toEqual([]);
  });

  it('a run holding no slot locks nothing', () => {
    expect(lockedOrigins(run({ state: 'complete' }))).toEqual([]);
    expect(lockedOrigins(run({ kind: 'general', state: 'paused:input', activeOrigin: 'https://acme.com' }))).toEqual([]);
  });
});

describe('findConflict (one live run per site)', () => {
  it('finds a live automation on the same site and names the site', () => {
    const live = run({ origins: ['http://localhost:8899'] });
    const clash = findConflict(['http://localhost:8899'], [live]);
    expect(clash?.run.id).toBe(live.id);
    expect(clash?.origin).toBe('http://localhost:8899');
  });

  it('treats ports on one host as the same site (shared cookies)', () => {
    expect(findConflict(['http://localhost:8787'], [run({ origins: ['http://localhost:8899'] })])).toBeDefined();
  });

  it('lets an automation start while a conversation works elsewhere', () => {
    const general = run({ kind: 'general', origins: ['https://acme.com', 'https://northgate.io'], activeOrigin: 'https://northgate.io' });
    expect(findConflict(['https://acme.com'], [general])).toBeUndefined();
    expect(findConflict(['https://northgate.io'], [general])?.run.id).toBe(general.id);
  });

  it('ignores finished runs and the run itself', () => {
    const done = run({ state: 'complete' });
    const self = run({});
    expect(findConflict(['https://acme.com'], [done])).toBeUndefined();
    expect(findConflict(['https://acme.com'], [self], self.id)).toBeUndefined();
  });
});
