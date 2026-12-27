// Tables of collected rows in IndexedDB: shared by the loop (which writes
// rows) and the service worker (which deletes them with their automation or
// conversation). Everything here stays on this device.
import Dexie from 'dexie';
import { db } from '../memory/db';
import type { Dataset, Recipe } from '../shared/types';
import type { CollectedRow } from './dedupe';
import { visibleColumns } from './recipe';
import { redactKeys } from '../llm/redact';

// An automation keeps one table for its whole life.
export const automationDatasetId = (taskId: string) => `ds:${taskId}`;
// A General conversation gets one table per instruction that collected.
export const conversationDatasetId = (runId: string, stepId: number) => `conv:${runId}:${stepId}`;

// Create the table, or bring its columns and recipe up to date.
export async function ensureDataset(
  id: string,
  init: { taskId: string; runId: string; title: string },
  recipe: Recipe,
): Promise<Dataset> {
  const now = Date.now();
  const existing = await db.datasets.get(id);
  const next: Dataset = {
    id,
    taskId: existing?.taskId ?? init.taskId,
    runId: existing?.runId ?? init.runId,
    title: existing?.title ?? init.title,
    columns: visibleColumns(recipe),
    keyField: recipe.keyField,
    rowCount: existing?.rowCount ?? 0,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    recipe,
  };
  await db.datasets.put(next);
  return next;
}

// Keys of every row already saved in a table: the collector's "known" set.
export async function knownKeys(datasetId: string): Promise<Set<string>> {
  const keys = await db.rows
    .where('[datasetId+key]')
    .between([datasetId, Dexie.minKey], [datasetId, Dexie.maxKey])
    .keys();
  return new Set(keys.map((k) => String((k as unknown as [string, string])[1])));
}

// Append new rows. A key already in the table is skipped by the unique index
// rather than duplicated. Returns the table's new row count. Rows are kept as
// the page showed them, except API keys (work package E): those never are.
export async function saveRows(datasetId: string, runId: string, rows: CollectedRow[]): Promise<number> {
  const now = Date.now();
  if (rows.length > 0) {
    const clean = (values: Record<string, string>) =>
      Object.fromEntries(Object.entries(values).map(([column, value]) => [column, redactKeys(value)]));
    try {
      await db.rows.bulkAdd(rows.map((r) => ({ datasetId, key: redactKeys(r.key), values: clean(r.values), runId, collectedAt: now })));
    } catch (err) {
      if (!(err instanceof Dexie.BulkError)) throw err;
    }
  }
  const rowCount = await db.rows.where('datasetId').equals(datasetId).count();
  await db.datasets.update(datasetId, { rowCount, updatedAt: now });
  return rowCount;
}

// "Delete collected data": the rows and previews go; the table and its
// columns stay, so the next run fills it again.
export async function clearDataset(datasetId: string): Promise<void> {
  await db.transaction('rw', db.rows, db.media, db.datasets, async () => {
    await db.rows.where('datasetId').equals(datasetId).delete();
    await db.media.where('datasetId').equals(datasetId).delete();
    await db.datasets.update(datasetId, { rowCount: 0, updatedAt: Date.now() });
  });
}

export async function deleteDatasets(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.transaction('rw', db.rows, db.media, db.datasets, async () => {
    await db.rows.where('datasetId').anyOf(ids).delete();
    await db.media.where('datasetId').anyOf(ids).delete();
    await db.datasets.bulkDelete(ids);
  });
}
