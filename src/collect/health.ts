// Is a recipe still reading the page it was made for? Sites change their
// layout; when they do, the selectors keep "working" but return nothing, or
// return blanks. These checks catch that before bad rows are saved.
import type { Recipe, RecipeField } from '../shared/types';
import { inEnglish, msg, type Key, type Msg, type Params } from '../i18n/core';

// reason is English (the model's history); reasonMsg is what screens show.
export type Health = { ok: true } | { ok: false; reason: string; reasonMsg: Msg };

function unhealthy(key: Key, params?: Params): Health {
  const reasonMsg = msg(key, params);
  return { ok: false, reason: inEnglish(reasonMsg), reasonMsg };
}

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
  if (rows.length === 0) return unhealthy('health.noItems');
  const fill = fillRates(rows, recipe.fields);
  if (recipe.keyField) {
    const key = recipe.fields.find((f) => f.id === recipe.keyField);
    if ((fill[recipe.keyField] ?? 0) < KEY_MIN_FILL) {
      return key ? unhealthy('health.keyEmpty', { column: key.name }) : unhealthy('health.keyEmptyUnnamed');
    }
  }
  for (const f of recipe.fields) {
    const was = recipe.golden.fill[f.id] ?? 0;
    if (was > 0 && (fill[f.id] ?? 0) < was * COLUMN_MIN_SHARE) {
      return unhealthy('health.columnEmpty', { column: f.name });
    }
  }
  return { ok: true };
}
