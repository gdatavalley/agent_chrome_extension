// From a confirmed column picker to a recipe, and from a re-labelled page
// back to the same columns (repair). Pure.
import type { Candidate, CandidateField, FieldKind, LabelAnswer, PickedColumn, Recipe, RecipeField } from '../shared/types';
import { KEY_MIN_FILL } from './health';
import { locale, t, type Key } from '../i18n/core';

export type { PickedColumn };

// A column the model didn't name is called after its kind, in the reader's
// language ("Text", "Bild"): the picker runs in the page, so that's the
// language the user confirms it in.
const KIND_KEYS: Record<FieldKind, Key> = {
  text: 'ui.kind.text', link: 'ui.kind.link', image: 'ui.kind.image',
  video: 'ui.kind.video', date: 'ui.kind.date', number: 'ui.kind.number',
};

export function defaultName(kind: FieldKind): string {
  const name = t(KIND_KEYS[kind]);
  return name.charAt(0).toLocaleUpperCase(locale()) + name.slice(1);
}

function cleanName(name: string, kind: FieldKind): string {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, 40);
  return n || defaultName(kind);
}

// The columns the picker starts with: the model's kept fields, or every field
// when there are no labels yet. Videos start unticked: a video is kept as its
// still image and a link, which is rarely what a table is for.
export function initialColumns(cand: Candidate, labels: LabelAnswer | null): Array<PickedColumn & { keep: boolean }> {
  return cand.fields.map((f) => {
    const l = labels?.fields.find((x) => x.field === f.id);
    const keep = f.kind === 'video' ? false : l ? l.keep : true;
    return { field: f.id, name: cleanName(l?.name ?? '', f.kind), keep };
  });
}

// A key must be on nearly every item, different on each, and not a count
// (counts change from run to run).
export const KEY_MIN_UNIQUE = 0.95;

function keyable(f: CandidateField): boolean {
  return f.fill >= KEY_MIN_FILL && f.unique >= KEY_MIN_UNIQUE && f.kind !== 'number';
}

// The fields that could tell items apart: the picker's "Spot repeats by".
export function keyOptions(cand: Candidate): CandidateField[] {
  return cand.fields.filter(keyable);
}

// The model's key when it holds up, else the best field that does: links
// first (a link to the item rarely changes), then text, dates, images.
export function pickKey(cand: Candidate, preferred: string | null | undefined): string | null {
  const p = preferred ? cand.fields.find((f) => f.id === preferred) : undefined;
  if (p && keyable(p)) return p.id;
  for (const kind of ['link', 'text', 'date', 'image'] as FieldKind[]) {
    const best = cand.fields
      .filter((f) => f.kind === kind && keyable(f))
      .sort((a, b) => b.unique - a.unique || b.fill - a.fill)[0];
    if (best) return best.id;
  }
  return null;
}

function toColumn(id: string, name: string, f: CandidateField, hidden = false): RecipeField {
  return { id, name: cleanName(name, f.kind), kind: f.kind, path: f.path, attr: f.attr, ...(hidden ? { hidden: true } : {}) };
}

export function buildRecipe(
  cand: Candidate,
  picked: PickedColumn[],
  preferredKey: string | null | undefined, // candidate field id, from the model
  pageUrl: string,
  names: Record<string, string> = {}, // the model's names, for a key that isn't picked
): Recipe {
  const byId = new Map(cand.fields.map((f) => [f.id, f]));
  const fields: RecipeField[] = [];
  const key = pickKey(cand, preferredKey);
  let keyField: string | null = null;
  for (const p of picked) {
    const f = byId.get(p.field);
    if (!f || fields.some((x) => x.path === f.path && x.attr === f.attr)) continue;
    const id = `c${fields.length + 1}`;
    fields.push(toColumn(id, p.name, f));
    if (p.field === key) keyField = id;
  }
  const keyF = key ? byId.get(key) : undefined;
  if (keyF && !keyField) {
    const id = `c${fields.length + 1}`;
    fields.push(toColumn(id, names[keyF.id] ?? defaultName(keyF.kind), keyF, true));
    keyField = id;
  }
  const fill: Record<string, number> = {};
  for (const col of fields) {
    const f = cand.fields.find((x) => x.path === col.path && x.attr === col.attr);
    fill[col.id] = f?.fill ?? 0;
  }
  return { itemSelector: cand.itemSelector, fields, keyField, golden: { count: cand.count, fill }, pageUrl };
}

// The confirmed column names, for a repair label call.
export function columnNames(recipe: Recipe): string[] {
  return recipe.fields.map((f) => f.name);
}

// Rebind an existing recipe's columns to a re-labelled page. Column ids stay
// the same, so rows saved before and after the repair line up. Returns null
// when a visible column has no field any more.
export function repairRecipe(old: Recipe, cand: Candidate, answer: LabelAnswer, pageUrl: string): Recipe | null {
  const byId = new Map(cand.fields.map((f) => [f.id, f]));
  const byName = new Map<string, CandidateField>();
  for (const a of answer.fields) {
    const f = byId.get(a.field);
    if (f && a.keep) byName.set(a.name.trim().toLowerCase(), f);
  }
  const fields: RecipeField[] = [];
  for (const col of old.fields) {
    const f = byName.get(col.name.trim().toLowerCase());
    if (!f) {
      if (col.hidden) continue;
      return null;
    }
    fields.push({ ...col, kind: f.kind, path: f.path, attr: f.attr });
  }
  const keyField = old.keyField && fields.some((f) => f.id === old.keyField) ? old.keyField : null;
  const fill: Record<string, number> = {};
  for (const col of fields) {
    const f = cand.fields.find((x) => x.path === col.path && x.attr === col.attr);
    fill[col.id] = f?.fill ?? 0;
  }
  return { itemSelector: cand.itemSelector, fields, keyField, golden: { count: cand.count, fill }, pageUrl };
}

// Columns shown in the table and in exports.
export function visibleColumns(recipe: Pick<Recipe, 'fields'>): Array<{ id: string; name: string; kind: FieldKind }> {
  return recipe.fields.filter((f) => !f.hidden).map((f) => ({ id: f.id, name: f.name, kind: f.kind }));
}

const norm = (name: string) => name.trim().toLowerCase();

// Re-learning an automation's page gives new column ids (c1, c2…). Reuse the
// old id of every column whose name is unchanged, so rows saved before the
// re-learn stay under their column, and give new columns ids never used.
export function alignColumnIds(old: Recipe, next: Recipe): Recipe {
  const byName = new Map(old.fields.map((f) => [norm(f.name), f.id]));
  let max = Math.max(0, ...old.fields.map((f) => Number(f.id.slice(1)) || 0));
  const used = new Set<string>();
  const remap = new Map<string, string>();
  for (const f of next.fields) {
    const was = byName.get(norm(f.name));
    if (was && !used.has(was)) {
      remap.set(f.id, was);
      used.add(was);
    } else {
      remap.set(f.id, `c${++max}`);
    }
  }
  const id = (x: string) => remap.get(x) ?? x;
  const fill: Record<string, number> = {};
  for (const [k, v] of Object.entries(next.golden.fill)) fill[id(k)] = v;
  return {
    ...next,
    fields: next.fields.map((f) => ({ ...f, id: id(f.id) })),
    keyField: next.keyField ? id(next.keyField) : null,
    golden: { ...next.golden, fill },
  };
}

// The model's names for a candidate's fields, by field id.
export function labelNames(labels: LabelAnswer | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of labels?.fields ?? []) out[l.field] = l.name;
  return out;
}
