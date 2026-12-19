// Remembered paths (tier-1 replay, spec §4.2) belong to the automation that
// saved them — by id, so renaming an automation keeps its path. Entries saved
// before ids were stored fall back to matching the title.
import type { CachedSequence, PageMemoryEntry, Task } from '../shared/types';

export function belongsTo(seq: CachedSequence, task: Pick<Task, 'id' | 'title'>): boolean {
  return seq.taskId != null ? seq.taskId === task.id : seq.taskTitle === task.title;
}

// The automation's most recently saved path across every remembered page.
export function latestPath(
  entries: readonly PageMemoryEntry[],
  task: Pick<Task, 'id' | 'title'>,
): { savedAt: number; steps: number } | null {
  let best: { savedAt: number; steps: number } | null = null;
  for (const entry of entries) {
    for (const seq of entry.successes) {
      if (!belongsTo(seq, task) || seq.steps.length === 0) continue;
      const savedAt = seq.savedAt ?? entry.updatedAt;
      if (!best || savedAt > best.savedAt) best = { savedAt, steps: seq.steps.length };
    }
  }
  return best;
}
