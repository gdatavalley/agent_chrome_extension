// Credit metering, mirroring the extension's creditsFor (spec §9.2).
// 1 credit = $0.001 of provider cost. Prices come from remote config (§7.6).
//
// Balances and charges are kept in whole MILLICREDITS (1 mc = $0.000001), so a
// call is billed what it actually cost. Rounding a call up to a whole credit
// overbilled a typical step by about half (a $0.0013 step paid 2 credits).
export interface PriceConfig {
  model: string;
  inputPer1M: number;
  cachedInputPer1M: number;
  outputPer1M: number;
  reasoningEffort: 'low' | 'medium' | 'high';
  // Prompts above this many input tokens are priced higher for the whole
  // request (gpt-5.6-luna: 2x input, 1.5x output past 272K). The proxy also
  // refuses prompts that could get near it; this is the second line.
  longContextThreshold?: number;
  longContextInputMultiplier?: number;
  longContextOutputMultiplier?: number;
}

export const DEFAULT_PRICE: PriceConfig = {
  model: 'gpt-5.6-luna',
  inputPer1M: 0.2,
  cachedInputPer1M: 0.02,
  outputPer1M: 1.2,
  reasoningEffort: 'low',
  longContextThreshold: 272_000,
  longContextInputMultiplier: 2,
  longContextOutputMultiplier: 1.5,
};

export interface UsageObject {
  prompt_tokens: number;
  completion_tokens: number;
  prompt_tokens_details?: { cached_tokens?: number };
}

/** Provider cost of one call in US dollars, long-context surcharge included. */
export function usdFor(usage: UsageObject, price: PriceConfig = DEFAULT_PRICE): number {
  const prompt = Math.max(0, usage.prompt_tokens || 0);
  const completion = Math.max(0, usage.completion_tokens || 0);
  const cachedIn = Math.min(prompt, Math.max(0, usage.prompt_tokens_details?.cached_tokens ?? 0));
  const uncachedIn = prompt - cachedIn;
  const long = price.longContextThreshold !== undefined && prompt > price.longContextThreshold;
  const inMul = long ? price.longContextInputMultiplier ?? 1 : 1;
  const outMul = long ? price.longContextOutputMultiplier ?? 1 : 1;
  return (
    (uncachedIn / 1e6) * price.inputPer1M * inMul +
    (cachedIn / 1e6) * price.cachedInputPer1M * inMul +
    (completion / 1e6) * price.outputPer1M * outMul
  );
}

/** What one call costs the user, in whole millicredits (rounded up to $0.000001). */
export function millicreditsFor(usage: UsageObject, price: PriceConfig = DEFAULT_PRICE): number {
  // The epsilon keeps float noise (e.g. 1872.0000000002) from adding a unit.
  return Math.max(0, Math.ceil(usdFor(usage, price) * 1e6 - 1e-6));
}

/** The same charge in credits (3 decimals), for logs, tokens and the UI. */
export function creditsFor(usage: UsageObject, price: PriceConfig = DEFAULT_PRICE): number {
  return millicreditsFor(usage, price) / 1000;
}

export const MC_PER_CREDIT = 1000;
export const toCredits = (mc: number): number => mc / MC_PER_CREDIT;
export const toMillicredits = (credits: number): number => Math.round(credits * MC_PER_CREDIT);
