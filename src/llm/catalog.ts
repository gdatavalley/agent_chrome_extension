// A provider's public model list (ProviderSpec.catalog), read without the key
// and kept for an hour in this page. Null when the provider has none or it
// can't be read: callers then fall back to the price table.
import type { ProviderId } from '../shared/types';
import type { CatalogModel, ProviderSpec } from './providers';

export type Catalog = Map<string, CatalogModel>;

const KEEP_MS = 60 * 60 * 1000;
const kept = new Map<ProviderId, { at: number; models: Promise<Catalog | null> }>();

export function providerCatalog(spec: ProviderSpec): Promise<Catalog | null> {
  const catalog = spec.catalog;
  if (!catalog) return Promise.resolve(null);
  const hit = kept.get(spec.id);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.models;
  const models = fetch(catalog.url, { credentials: 'omit', signal: AbortSignal.timeout(10_000) })
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => {
      const list = json ? catalog.read(json) : null;
      return list && list.size > 0 ? list : null;
    })
    .catch(() => null);
  kept.set(spec.id, { at: Date.now(), models });
  // A failed read is tried again next time, not kept for an hour.
  void models.then((list) => { if (!list) kept.delete(spec.id); });
  return models;
}

// True only when the list was read and the model isn't on it.
export async function notOffered(spec: ProviderSpec, model: string): Promise<boolean> {
  const list = await providerCatalog(spec);
  return !!list && !list.has(model.trim());
}

// For tests: forget what was read.
export function forgetCatalogs(): void {
  kept.clear();
}
