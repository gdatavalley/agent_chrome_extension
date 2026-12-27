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

export type Effort = Exclude<ModelConfig['reasoningEffort'], 'off'>;

// What a provider's public model list says about one model.
export interface CatalogModel {
  pictures: boolean; // it accepts pictures, which the agent sometimes sends
  price?: ModelPrice;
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
  // How the reasoning effort is sent. Unset: OpenAI's `reasoning_effort`.
  effort?(effort: Effort): Record<string, unknown>;
  // Each answer says what the call cost in dollars (`usage.cost`), so runs
  // show the real cost of any model, priced here or not.
  reportsCost?: true;
  // A public list of the provider's models, read without the key: Settings ›
  // Models offers the ones that take pictures and shows their prices.
  catalog?: { url: string; read(json: unknown): Map<string, CatalogModel> };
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

// OpenRouter's prices for the models it suggests, read on 27 December 2026
// from https://openrouter.ai/api/v1/models. Its answers carry the real cost
// of each call, so these only show before a model is used, when the live list
// can't be read.
const OPENROUTER_PRICES: Record<string, KnownModel> = {
  'openai/gpt-5.6-luna': price(0.2, 0.02, 1.2),
  'openai/gpt-6-luna': price(0.1, 0.01, 0.5),
  'anthropic/claude-haiku-5.5': price(0.1, 0.01, 0.5),
  'google/gemini-3.5-flash-lite': price(0.3, 0.03, 2.5),
  'mistralai/mistral-5-flash': price(0.084, 0.01, 0.24),
  'deepseek/deepseek-v4.1-flash': price(0.05, 0.018, 0.24),
  'qwen/qwen3.8-flash': price(0.15, 0.016, 0.47),
  'google/gemini-3.8-flash': price(0.825, 0.0825, 4.125),
  'openai/gpt-6.1-terra': price(1, 0.05, 5),
  'anthropic/claude-sonnet-5.6': price(2, 0.1, 10),
  'openai/gpt-6.2-sol': price(2, 0.1, 10),
};

// OpenRouter's model list: prices are dollars per token, as strings.
function readOpenRouterModels(json: unknown): Map<string, CatalogModel> {
  const out = new Map<string, CatalogModel>();
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return out;
  const perMillion = (v: unknown) => {
    const n = typeof v === 'string' || typeof v === 'number' ? Number(v) : NaN;
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6 * 1e6) / 1e6 : undefined;
  };
  for (const m of data as Array<Record<string, any>>) {
    const id = typeof m?.id === 'string' ? m.id : '';
    // Free models may train on what they get, so they never route with
    // data collection denied.
    if (!id || id.endsWith(':free')) continue;
    const input = perMillion(m.pricing?.prompt);
    const output = perMillion(m.pricing?.completion);
    const pictures = Array.isArray(m.architecture?.input_modalities) && m.architecture.input_modalities.includes('image');
    out.set(id, {
      pictures,
      ...(input !== undefined && output !== undefined
        ? { price: { inputPer1M: input, cachedInputPer1M: perMillion(m.pricing?.input_cache_read) ?? input, outputPer1M: output } }
        : {}),
    });
  }
  return out;
}

// OpenCode Zen's prices for the models it suggests, read on 27 December 2026
// from https://opencode.ai/inference/v1/models. Like OpenRouter, its answers
// carry the real cost of each call.
const OPENCODE_PRICES: Record<string, KnownModel> = {
  'gpt-5.6-luna': price(0.2, 0.02, 1.2),
  'gpt-6-luna': price(0.1, 0.01, 0.5),
  'claude-haiku-5-5': price(0.1, 0.01, 0.5),
  'gemini-3.5-flash-lite': price(0.3, 0.03, 2.5),
  'glm-5.3-flash': price(0.15, 0.03, 0.5),
  'qwen3.8-flash': price(0.15, 0.016, 0.47),
  'deepseek-v4.1-flash': price(0.12, 0.0024, 0.48),
  'minimax-m3.1-flash': price(0.15, 0.015, 0.6),
  'gemini-3.8-flash': price(0.75, 0.075, 3.75),
  'gpt-6.2-sol': price(2, 0.1, 10),
  'claude-sonnet-5-6': price(2, 0.1, 10),
};

// OpenCode's model list: prices are dollars per million tokens, as numbers.
// Every chat model answers on its OpenAI-style address, whichever format the
// list says it prefers.
function readOpenCodeModels(json: unknown): Map<string, CatalogModel> {
  const out = new Map<string, CatalogModel>();
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return out;
  const dollars = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
  for (const m of data as Array<Record<string, any>>) {
    const id = typeof m?.id === 'string' ? m.id : '';
    if (!id || (m.type !== undefined && m.type !== 'chat')) continue;
    const input = dollars(m.cost?.text?.input?.price);
    const output = dollars(m.cost?.text?.output?.price);
    // Free models are there to try OpenCode's own app, and some train on
    // what they get.
    if (id.endsWith('-free') || (input === 0 && output === 0)) continue;
    const modalities = m.modalities?.input;
    const pictures = Array.isArray(modalities) && modalities.some((x) => typeof x === 'string' && x.startsWith('image'));
    out.set(id, {
      pictures,
      ...(input !== undefined && output !== undefined
        ? { price: { inputPer1M: input, cachedInputPer1M: dollars(m.cost?.text?.input?.cache?.read) ?? input, outputPer1M: output } }
        : {}),
    });
  }
  return out;
}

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
  openrouter: {
    id: 'openrouter',
    name: 'OpenRouter',
    origin: 'https://openrouter.ai/*',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    body: {
      // Without this OpenRouter may route to providers that keep or train on
      // what they get.
      provider: { data_collection: 'deny' },
      // As on our server: enough for an action, and a cap on a runaway answer.
      max_tokens: 8192,
    },
    effort: (effort) => ({ reasoning: { effort } }),
    reportsCost: true,
    catalog: { url: 'https://openrouter.ai/api/v1/models', read: readOpenRouterModels },
    keyPlaceholder: 'sk-or-v1-…',
    keyPage: 'https://openrouter.ai/settings/keys',
    startModel: 'openai/gpt-5.6-luna',
    suggested: Object.keys(OPENROUTER_PRICES),
    prices: OPENROUTER_PRICES,
  },
  opencode: {
    id: 'opencode',
    // Zen is OpenCode's pay-as-you-go service, which these keys are paid
    // from. Its Go plan is for coding agents, so it isn't offered.
    name: 'OpenCode Zen',
    origin: 'https://opencode.ai/*',
    url: 'https://opencode.ai/inference/openai/v1/chat/completions',
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    // As on our server: enough for an action, and a cap on a runaway answer.
    body: { max_tokens: 8192 },
    reportsCost: true,
    catalog: { url: 'https://opencode.ai/inference/v1/models', read: readOpenCodeModels },
    keyPlaceholder: 'oc_…',
    keyPage: 'https://opencode.ai/console',
    startModel: 'gpt-5.6-luna',
    suggested: Object.keys(OPENCODE_PRICES),
    prices: OPENCODE_PRICES,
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
