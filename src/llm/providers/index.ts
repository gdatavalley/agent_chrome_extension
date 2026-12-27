// The providers a user can bring their own API key for: one entry each, and
// the rest of the code reads from here (PROJECT.md › Adding an own-key
// provider). Credits never use this table: our server picks their model.
import type { KeyRecord, ModelConfig, ProviderId } from '../../shared/types';

// A model's price in US dollars per million tokens.
export type ModelPrice = Pick<ModelConfig, 'inputPer1M' | 'cachedInputPer1M' | 'outputPer1M'
  | 'longContextThreshold' | 'longContextInputMultiplier' | 'longContextOutputMultiplier'>;

export interface KnownModel extends ModelPrice {
  // The model refuses reasoning_effort, so the call leaves it out.
  noEffort?: true;
}

export interface ProviderSpec {
  id: ProviderId;
  name: string; // a brand name, never translated
  // The host permission the calls need, asked for when a key is added.
  origin: string;
  // The only address that ever receives this provider's key.
  url: string;
  headers(key: string): Record<string, string>;
  // Request fields only this provider's address takes.
  body?: Record<string, unknown>;
  keyPlaceholder: string;
  // Where the user makes, limits and deletes keys. Shown beside the key
  // field; the agent may never open it (KEY_SITES in shared/origins.ts).
  keyPage: string;
  startModel: string;
  // Offered in Settings › Models, in this order. Any other id can be typed.
  suggested: string[];
  prices: Record<string, KnownModel>;
}

// OpenAI's price list, read on 27 December 2026 from
// https://developers.openai.com/api/docs/pricing. Above 272K input tokens the
// whole request costs more: input ×2, output ×1.5, where the page lists it.
const LONG = { longContextThreshold: 272_000, longContextInputMultiplier: 2, longContextOutputMultiplier: 1.5 };
const price = (input: number, cached: number, output: number, long = false): KnownModel => ({
  inputPer1M: input, cachedInputPer1M: cached, outputPer1M: output, ...(long ? LONG : {}),
});

const OPENAI_PRICES: Record<string, KnownModel> = {
  'gpt-6.3-astra': price(8, 0.4, 40, true),
  'gpt-6.2-astra': price(8, 0.4, 40, true),
  'gpt-6.2-sol': price(2, 0.1, 10, true),
  'gpt-6.1-sol': price(2, 0.1, 10, true),
  'gpt-6.1-terra': price(1, 0.05, 5, true),
  'gpt-6-astra': price(10, 1, 50, true),
  'gpt-6-sol': price(2, 0.2, 10, true),
  'gpt-6-luna': price(0.1, 0.01, 0.5, true),
  'gpt-5.6-sol': price(5, 0.5, 30, true),
  'gpt-5.6-terra': price(2, 0.2, 12, true),
  'gpt-5.6-luna': price(0.2, 0.02, 1.2, true),
  'gpt-5.5': price(5, 0.5, 30, true),
  // The pro models have no cached price: every input token costs the same.
  'gpt-5.5-pro': price(30, 30, 180, true),
  'gpt-5.4': price(2.5, 0.25, 15, true),
  'gpt-5.4-pro': price(30, 30, 180, true),
  'gpt-5.4-mini': price(0.75, 0.075, 4.5),
  'gpt-5.4-nano': price(0.2, 0.02, 1.25),
  'gpt-5.2': price(1.75, 0.175, 14),
  'gpt-5.2-pro': price(21, 21, 168),
  'gpt-5.1': price(1.25, 0.125, 10),
  'gpt-4.1': { ...price(2, 0.5, 8), noEffort: true },
  'gpt-4.1-mini': { ...price(0.4, 0.1, 1.6), noEffort: true },
  'gpt-4o': { ...price(2.5, 1.25, 10), noEffort: true },
  'gpt-4o-mini': { ...price(0.15, 0.075, 0.6), noEffort: true },
};

export const PROVIDERS: Record<ProviderId, ProviderSpec> = {
  openai: {
    id: 'openai',
    name: 'OpenAI',
    origin: 'https://api.openai.com/*',
    url: 'https://api.openai.com/v1/chat/completions',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    body: {
      store: false,
      // Without this OpenAI stores most of every prompt for reuse and bills it
      // at 1.25x the input price. Nothing is reused: the page changes every
      // step (PROGRESS.md, pricing check).
      prompt_cache_options: { mode: 'explicit' },
    },
    keyPlaceholder: 'sk-…',
    keyPage: 'https://platform.openai.com/api-keys',
    startModel: 'gpt-5.6-luna',
    suggested: [
      'gpt-5.6-luna', 'gpt-6-luna', 'gpt-5.4-nano', 'gpt-5.4-mini', 'gpt-6.1-terra',
      'gpt-5.6-terra', 'gpt-6.2-sol', 'gpt-5.6-sol', 'gpt-6.3-astra',
    ],
    prices: OPENAI_PRICES,
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];

export function isProviderId(id: unknown): id is ProviderId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PROVIDERS, id);
}

// The provider's facts about a model id. A dated snapshot
// ("gpt-5.4-mini-2026-03-17") is priced as its model.
export function knownModel(provider: ProviderId, model: string): KnownModel | undefined {
  const prices = PROVIDERS[provider].prices;
  const id = model.trim();
  return prices[id] ?? prices[id.replace(/-\d{4}-\d{2}-\d{2}$/, '')];
}

// The key the agent uses: the one the user chose, or else the newest one.
// Key and provider always come from the same record, so a key can never be
// sent to another provider's address.
export function keyInUse(keys: readonly KeyRecord[], chosenId: string | null | undefined): KeyRecord | undefined {
  const usable = keys.filter((k) => isProviderId(k.provider));
  return usable.find((k) => k.id === chosenId)
    ?? [...usable].sort((a, b) => b.createdAt - a.createdAt)[0];
}
