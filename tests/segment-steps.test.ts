import { describe, it, expect } from 'vitest';
import { columnsRow, foldSegment, instructionFor, segmentSteps } from '../src/ui/segments';
import type { Step } from '../src/shared/types';

let id = 0;
function step(over: Partial<Step>): Step {
  id += 1;
  return { id, runId: 'r', n: 0, ts: id, tier: 2, kind: 'action', verb: 'Clicked', ...over };
}
const you = (note: string) => step({ kind: 'instruction', verb: 'You', note });
const act = (n: number) => step({ n });
const done = (n: number, note = 'ok') => step({ n, kind: 'system', verb: 'Done', note });

describe('segmentSteps', () => {
  it('an automation run is one segment with no instruction', () => {
    const segs = segmentSteps([step({ kind: 'info', verb: 'Reading the page…' }), act(1), act(2), done(3)]);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.instruction).toBeUndefined();
    expect(segs[0]!.rows).toHaveLength(4);
  });

  it('a conversation splits at each instruction', () => {
    const segs = segmentSteps([you('find listings'), act(1), act(2), done(3), you('now check eBay'), act(4)]);
    expect(segs.map((s) => s.instruction?.note)).toEqual(['find listings', 'now check eBay']);
    expect(segs.map((s) => s.rows.length)).toEqual([3, 1]);
  });

  it('an instruction with no steps yet is still a segment', () => {
    const segs = segmentSteps([you('go')]);
    expect(segs).toHaveLength(1);
    expect(segs[0]!.rows).toEqual([]);
  });
});

describe('foldSegment', () => {
  it('a finished instruction collapses to its outcome', () => {
    const [seg] = segmentSteps([you('find'), act(1), act(2), act(9), done(10)]);
    const f = foldSegment(seg!, true);
    expect(f.visible.map((s) => s.n)).toEqual([10]);
    expect(f.label).toBe('Show steps 01 to 09');
  });

  it('the current instruction keeps short runs whole', () => {
    const [seg] = segmentSteps([you('go'), act(11), act(12), act(13), act(14)]);
    const f = foldSegment(seg!, false);
    expect(f.folded).toEqual([]);
    expect(f.visible).toHaveLength(4);
  });

  it('the current instruction folds all but its last three rows once it runs long', () => {
    const [seg] = segmentSteps([you('go'), ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(act)]);
    const f = foldSegment(seg!, false);
    expect(f.visible.map((s) => s.n)).toEqual([9, 10, 11]);
    expect(f.label).toBe('Show steps 01 to 08');
  });

  it('names a single folded step, and unnumbered rows by count', () => {
    const [one] = segmentSteps([you('go'), act(1), done(2)]);
    expect(foldSegment(one!, true).label).toBe('Show step 01');
    const [info] = segmentSteps([you('go'), step({ kind: 'info', verb: 'Reading the page…' }), done(1)]);
    expect(foldSegment(info!, true).label).toBe('Show 1 earlier row');
  });
});

describe('instructionFor', () => {
  it('finds the instruction a Done row answered', () => {
    const steps = [you('first'), act(1), done(2), you('second'), act(3), done(4)];
    expect(instructionFor(steps, steps[2]!.id!)?.note).toBe('first');
    expect(instructionFor(steps, steps[5]!.id!)?.note).toBe('second');
    expect(instructionFor(steps, 99_999)).toBeUndefined();
  });
});

describe('columnsRow', () => {
  const picker = (extra: Record<string, unknown> = {}) => step({
    kind: 'columns', verb: 'Choose the columns',
    picker: {
      candidates: [{ itemSelector: 'div.post', count: 26, fields: [] }],
      index: 0, labels: null, passed: [], pageUrl: 'https://s/', ...extra,
    },
  });

  it('says what was found and what the user did with it', () => {
    expect(columnsRow(picker())).toEqual({ verb: 'Found', target: '26 items', note: 'waiting for you to choose the columns' });
    expect(columnsRow(picker({ decision: { kind: 'confirm', columns: [{ field: 'f1', name: 'A' }, { field: 'f2', name: 'B' }] }, handled: true })).note)
      .toBe('2 columns confirmed');
    expect(columnsRow(picker({ decision: { kind: 'next' }, handled: true })).note).toBe('tried the next match');
    expect(columnsRow(picker({ decision: { kind: 'hint', hint: 'comments' }, handled: true })).note).toBe('looked for \u201ccomments\u201d');
    expect(columnsRow(picker({ handled: true })).note).toBe('replaced by a new instruction');
  });
});
