import { describe, it, expect } from 'vitest';
import { creditsFor, usdFor } from '../src/shared/meter';
import { DEFAULT_MODEL } from '../src/shared/types';

const price = DEFAULT_MODEL;
// The rates without the long-context step, so million-token sums stay linear.
const flat = { ...DEFAULT_MODEL, longContextThreshold: undefined };

describe('creditsFor (extension copy, spec §9.2)', () => {
  it('weights uncached input, cached input and output correctly', () => {
    expect(creditsFor({
      prompt_tokens: 2_000_000,
      completion_tokens: 1_000_000,
      prompt_tokens_details: { cached_tokens: 1_000_000 },
    }, flat)).toBe(1420);
  });

  it('bills the exact cost, as the server does: 1.872 credits, not 2', () => {
    expect(creditsFor({ prompt_tokens: 9000, completion_tokens: 60 }, price)).toBe(1.872);
  });

  it('treats missing cached_tokens as zero', () => {
    expect(creditsFor({ prompt_tokens: 1_000_000, completion_tokens: 0 }, flat)).toBe(200);
  });

  it('prices a prompt past 272K input tokens at the long-context rate', () => {
    expect(usdFor({ prompt_tokens: 300_000, completion_tokens: 10_000 }, price))
      .toBeCloseTo(0.3 * 0.2 * 2 + 0.01 * 1.2 * 1.5, 10);
  });

  it('usdFor and creditsFor agree (1 credit = $0.001)', () => {
    const usage = { prompt_tokens: 9000, completion_tokens: 60, prompt_tokens_details: { cached_tokens: 2000 } };
    expect(creditsFor(usage, price)).toBeCloseTo(usdFor(usage, price) * 1000, 3);
  });

  it('a whole run adds up without float drift', () => {
    let total = 0;
    for (let i = 0; i < 1000; i++) total += creditsFor({ prompt_tokens: 9000, completion_tokens: 60 }, price);
    expect(Math.round(total * 1000)).toBe(1_872_000);
  });
});
