// Is a recipe still reading the page it was made for? Sites change their
// layout; when they do, the selectors keep "working" but return nothing, or
// return blanks. These checks catch that before bad rows are saved.
import type { Recipe, RecipeField } from '../shared/types';

export type Health = { ok: true } | { ok: false; reason: string };

// A key column must be filled on nearly every item to be trusted.
export const KEY_MIN_FILL = 0.9;
// A column may thin out a little run to run, not collapse.
export const COLUMN_MIN_SHARE = 0.7;

export function fillRates(
  rows: Array<Record<string, string>>,
  fields: Array<Pick<RecipeField, 'id'>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of fields) {
    const filled = rows.filter((r) => (r[f.id] ?? '').trim() !== '').length;
    out[f.id] = rows.length > 0 ? Math.round((filled / rows.length) * 100) / 100 : 0;
  }
  return out;
}

// What a healthy page looks like, from the rows read when the columns were
// confirmed.
export function goldenFrom(
  rows: Array<Record<string, string>>,
  fields: Array<Pick<RecipeField, 'id'>>,
): Recipe['golden'] {
  return { count: rows.length, fill: fillRates(rows, fields) };
}

export function checkHealth(
  recipe: Pick<Recipe, 'fields' | 'keyField' | 'golden'>,
  rows: Array<Record<string, string>>,
): Health {
  if (rows.length === 0) return { ok: false, reason: 'No items were found on the page.' };
  const fill = fillRates(rows, recipe.fields);
  if (recipe.keyField) {
    const key = recipe.fields.find((f) => f.id === recipe.keyField);
    if ((fill[recipe.keyField] ?? 0) < KEY_MIN_FILL) {
      return { ok: false, reason: `The ${key?.name ?? 'key'} column is empty on most items.` };
    }
  }
  for (const f of recipe.fields) {
    const was = recipe.golden.fill[f.id] ?? 0;
    if (was > 0 && (fill[f.id] ?? 0) < was * COLUMN_MIN_SHARE) {
      return { ok: false, reason: `The ${f.name} column is mostly empty now.` };
    }
  }
  return { ok: true };
}
