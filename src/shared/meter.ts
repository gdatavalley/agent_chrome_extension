// The credit formula from spec §9.2, kept identical to backend/src/meter.ts.
// 1 credit = $0.001 of provider cost, billed exactly (to the millicredit):
// rounding each call up to a whole credit overbilled a typical step by about
// half. Prices come from remote config, never hard-coded (§7.6).
import type { ModelConfig, UsageObject } from './types';

type Price = Pick<ModelConfig, 'inputPer1M' | 'cachedInputPer1M' | 'outputPer1M'
  | 'longContextThreshold' | 'longContextInputMultiplier' | 'longContextOutputMultiplier'>;

/** Provider cost of one call in US dollars, long-context surcharge included. */
export function usdFor(usage: UsageObject, price: Price): number {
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

/** Credits for one call, to 3 decimals: what the server charges for it. */
export function creditsFor(usage: UsageObject, price: Price): number {
  // Whole millicredits, rounded up only below a millionth of a dollar; the
  // epsilon keeps float noise from adding one.
  return Math.max(0, Math.ceil(usdFor(usage, price) * 1e6 - 1e-6)) / 1000;
}
