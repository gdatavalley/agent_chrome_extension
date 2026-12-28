import { describe, it, expect } from 'vitest';
import { creditsFor, DEFAULT_PRICE, millicreditsFor, toCredits, toMillicredits, usdFor } from './meter';

// The rates without the long-context step, so million-token sums stay linear.
const FLAT = { ...DEFAULT_PRICE, longContextThreshold: undefined };

describe('creditsFor (spec §9.2)', () => {
  it('weights uncached input, cached input and output correctly', () => {
    // 1M uncached in ($0.10) + 1M cached in ($0.01) + 1M out ($0.50) = $0.61 → 610 credits
    expect(creditsFor({
      prompt_tokens: 2_000_000,
      completion_tokens: 1_000_000,
      prompt_tokens_details: { cached_tokens: 1_000_000 },
    }, FLAT)).toBe(610);
  });

  it('bills the exact cost, not a whole credit per call', () => {
    // 9000 in uncached ($0.0009) + 60 out ($0.00003) = $0.00093 → 0.93 credits
    expect(millicreditsFor({ prompt_tokens: 9000, completion_tokens: 60 })).toBe(930);
    expect(creditsFor({ prompt_tokens: 9000, completion_tokens: 60 })).toBe(0.93);
  });

  it('rounds up only below a millionth of a dollar', () => {
    // 1 output token = $0.0000005 → 0.5 mc → 1 mc; 3 → 1.5 mc → 2 mc
    expect(millicreditsFor({ prompt_tokens: 0, completion_tokens: 1 })).toBe(1);
    expect(millicreditsFor({ prompt_tokens: 0, completion_tokens: 3 })).toBe(2);
    expect(millicreditsFor({ prompt_tokens: 0, completion_tokens: 0 })).toBe(0);
  });

  it('treats missing cached_tokens as zero (overcharges, never undercharges)', () => {
    expect(creditsFor({ prompt_tokens: 1_000_000, completion_tokens: 0 }, FLAT)).toBe(100);
  });

  it('ignores a cached count larger than the prompt', () => {
    expect(creditsFor({
      prompt_tokens: 1_000_000, completion_tokens: 0, prompt_tokens_details: { cached_tokens: 5_000_000 },
    }, FLAT)).toBe(10);
  });

  it('is linear in output tokens (5x input rate)', () => {
    expect(creditsFor({ prompt_tokens: 0, completion_tokens: 1_000_000 })).toBe(500);
  });

  it('applies the long-context price above 272K input tokens to the whole request', () => {
    // At the threshold: normal price.
    expect(usdFor({ prompt_tokens: 272_000, completion_tokens: 0 })).toBeCloseTo(0.0272, 10);
    // Past it: 2x input, 1.5x output, for every token.
    expect(usdFor({ prompt_tokens: 300_000, completion_tokens: 10_000 }))
      .toBeCloseTo(0.3 * 0.1 * 2 + 0.01 * 0.5 * 1.5, 10);
  });

  it('respects price overrides from remote config (§7.6)', () => {
    expect(creditsFor(
      { prompt_tokens: 1_000_000, completion_tokens: 0 },
      { ...FLAT, inputPer1M: 5.0 },
    )).toBe(5000);
  });

  it('a 3,000-credit pack is $3.00 of model use', () => {
    expect(toMillicredits(3000)).toBe(3_000_000);
    expect(toCredits(3_000_000) / 1000).toBe(3);
  });

  it('never returns a negative charge for malformed usage', () => {
    expect(millicreditsFor({ prompt_tokens: -5, completion_tokens: -5 })).toBe(0);
  });
});
