import { describe, it, expect } from 'vitest';
import { belongsTo, latestPath } from '../src/memory/paths';
import type { CachedSequence, PageMemoryEntry } from '../src/shared/types';

const task = { id: 't1', title: 'Download invoices' };
const seq = (over: Partial<CachedSequence>): CachedSequence => ({
  taskTitle: 'Download invoices', outcome: 'ok', steps: [{ role: 'button', name: 'Download' }], ...over,
});
const entry = (successes: CachedSequence[], updatedAt = 1_000): PageMemoryEntry => ({
  fingerprint: `f${updatedAt}`, origin: 'https://acme.com', url: 'https://acme.com/', actions: {},
  successes, failures: [], updatedAt, ttl: Infinity,
});

describe('belongsTo (tier-1 replay is keyed by automation)', () => {
  it('matches by id, so a renamed automation keeps its remembered path', () => {
    expect(belongsTo(seq({ taskId: 't1', taskTitle: 'Old name' }), task)).toBe(true);
  });

  it('never matches another automation that happens to share the title', () => {
    expect(belongsTo(seq({ taskId: 't2' }), task)).toBe(false);
  });

  it('falls back to the title for paths saved before ids were stored', () => {
    expect(belongsTo(seq({ taskId: undefined }), task)).toBe(true);
    expect(belongsTo(seq({ taskId: undefined, taskTitle: 'Something else' }), task)).toBe(false);
  });
});

describe('latestPath', () => {
  it('finds the most recently saved path across pages', () => {
    const found = latestPath([
      entry([seq({ taskId: 't1', savedAt: 5_000 })]),
      entry([seq({ taskId: 't1', savedAt: 9_000, steps: [{ role: 'a', name: 'b' }, { role: 'c', name: 'd' }] })], 2_000),
      entry([seq({ taskId: 't2', savedAt: 99_000 })], 3_000),
    ], task);
    expect(found).toEqual({ savedAt: 9_000, steps: 2 });
  });

  it('uses the page update time for older paths, and is null when there is none', () => {
    expect(latestPath([entry([seq({})], 4_000)], task)).toEqual({ savedAt: 4_000, steps: 1 });
    expect(latestPath([entry([seq({ steps: [] })])], task)).toBeNull();
    expect(latestPath([], task)).toBeNull();
  });
});
