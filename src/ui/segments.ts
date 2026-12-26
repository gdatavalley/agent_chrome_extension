// Grouping a run's step rows for display. A general conversation is a series
// of instructions, each followed by the steps it caused; an automation run is
// one segment with no instruction. Pure, so the folding rules are unit-tested.
import type { Step } from '../shared/types';
import { t, tn } from '../i18n/core';

export interface Segment {
  key: string;
  instruction?: Step; // the "you" row that opened this segment
  rows: Step[]; // everything the agent did in response, in order
}

export function segmentSteps(steps: readonly Step[]): Segment[] {
  const segments: Segment[] = [];
  let current: Segment | undefined;
  for (const step of steps) {
    if (step.kind === 'instruction') {
      current = { key: `i${step.id ?? step.ts}`, instruction: step, rows: [] };
      segments.push(current);
      continue;
    }
    if (!current) {
      current = { key: 'start', rows: [] };
      segments.push(current);
    }
    current.rows.push(step);
  }
  return segments;
}

// How many trailing rows of the segment still being worked on stay visible
// before the earlier ones fold away.
const CURRENT_TAIL = 3;
const CURRENT_FOLD_AFTER = 5;

export interface FoldedSegment {
  folded: Step[];
  visible: Step[];
  label: string; // "Show steps 01 to 09"
}

// A finished segment (an earlier instruction) collapses to its last row —
// usually Done — so the conversation reads as instruction → outcome. The
// segment still in play keeps its last few rows in view.
export function foldSegment(segment: Segment, finished: boolean): FoldedSegment {
  const { rows } = segment;
  let cut = 0;
  if (finished) cut = Math.max(0, rows.length - 1);
  else if (rows.length > CURRENT_FOLD_AFTER) cut = rows.length - CURRENT_TAIL;
  const folded = rows.slice(0, cut);
  return { folded, visible: rows.slice(cut), label: foldLabel(folded) };
}

function foldLabel(folded: readonly Step[]): string {
  const numbered = folded.map((s) => s.n).filter((n) => n > 0);
  if (numbered.length === 0) return tn('ui.fold.rows', folded.length);
  const lo = String(Math.min(...numbered)).padStart(2, '0');
  const hi = String(Math.max(...numbered)).padStart(2, '0');
  return lo === hi ? t('ui.fold.step', { step: lo }) : t('ui.fold.steps', { from: lo, to: hi });
}

// A column-picker row once it's out of the way: what was found and what the
// user did with it, in the reader's language. The picker itself is drawn by
// the side panel.
export function columnsRow(step: Step): { verb: string; target: string; note?: string } {
  const p = step.picker;
  const cand = p?.candidates[p.index];
  const target = cand ? tn('ui.columns.items', cand.count) : t('ui.columns.aList');
  const d = p?.decision;
  let note: string | undefined;
  if (d?.kind === 'confirm') note = tn('ui.columns.confirmed', d.columns.length);
  else if (d?.kind === 'next') note = t('ui.columns.next');
  else if (d?.kind === 'hint') note = t('ui.columns.hint', { hint: d.hint });
  else if (d?.kind === 'cancel') note = t('ui.columns.cancelled');
  else if (p?.handled) note = t('ui.columns.replaced');
  else note = t('ui.columns.waiting');
  return { verb: t('ui.columns.found'), target, note };
}

// The instruction text a Done row answered — for "Save as automation".
export function instructionFor(steps: readonly Step[], stepId: number): Step | undefined {
  let last: Step | undefined;
  for (const s of steps) {
    if (s.kind === 'instruction') last = s;
    if (s.id === stepId) return last;
  }
  return undefined;
}
