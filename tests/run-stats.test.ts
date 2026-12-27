import { describe, it, expect } from 'vitest';
import {
  costLabel, modelDetails, outcomeLabel, stepsLabel, stepStats, summarizeRuns, formatCredits, formatTokens, formatUsd,
} from '../src/shared/run-stats';
import type { Gate, Run, Step } from '../src/shared/types';
import { LANGS, useDictionary } from '../src/i18n/core';
import { DICTIONARIES } from '../src/i18n/all';
import { en } from '../src/i18n/en';

function run(over: Partial<Run>): Run {
  return {
    id: 'r', kind: 'automation', taskId: 't', taskTitle: 'Download invoices',
    state: 'complete', origins: ['https://acme.com'], readOnly: true,
    maxSteps: 50, stepCount: 9, creditsUsed: 12, tier: 2, scheduled: false,
    startedAt: 1_000, endedAt: 61_000, ...over,
  };
}

describe('outcomeLabel', () => {
  it('names how a run ended', () => {
    expect(outcomeLabel(run({}))).toBe('Completed');
    expect(outcomeLabel(run({ tier: 1 }))).toBe('Completed, replayed');
    expect(outcomeLabel(run({ state: 'stopped:stuck' }))).toBe('Stopped, stuck');
    expect(outcomeLabel(run({ state: 'stopped:user' }))).toBe('Stopped by you');
    expect(outcomeLabel(run({ state: 'stopped:cap', error: 'Stopped after 50 steps' }))).toBe('Hit the step limit');
    expect(outcomeLabel(run({ state: 'stopped:cap', error: 'Hit the per-run credit cap.' }))).toBe('Hit the credit cap');
    expect(outcomeLabel(run({ state: 'stopped:cap', error: 'run has no tab' }))).toBe('Stopped, error');
  });

  it('names a run that has not ended', () => {
    expect(outcomeLabel(run({ state: 'running' }))).toBe('Working');
    expect(outcomeLabel(run({ state: 'paused:input' }))).toBe('Waiting on you');
    expect(outcomeLabel(run({ state: 'paused:credits', error: 'out of credits' }))).toBe('Paused, out of credits');
    expect(outcomeLabel(run({ state: 'paused:licence', error: 'a licence is needed' }))).toBe('Paused, licence needed');
    expect(outcomeLabel(run({ state: 'paused:auth', error: 'not signed in' }))).toBe('Paused, sign-in needed');
    expect(outcomeLabel(run({ state: 'paused:auth', error: 'key: no API key stored' }))).toBe('Paused, key problem');
    expect(outcomeLabel(run({ state: 'queued', error: 'no-access:https://acme.com/*' }))).toBe('Blocked, needs site access');
  });
});

describe('modelDetails (never names the model behind credits)', () => {
  const shown = (over: Partial<Run>) => {
    const { model, text } = modelDetails(run(over));
    return `${model ?? ''}${text}`;
  };

  it('a credits run shows only the billing, even with a model recorded', () => {
    expect(modelDetails(run({ billing: 'hosted', model: 'gpt-5.6-luna', effort: 'low' }))).toEqual({ text: 'credits' });
    expect(modelDetails(run({ billing: 'hosted' }))).toEqual({ text: 'credits' });
  });

  it('a run recorded before billing was stored counts as credits if it spent any', () => {
    expect(modelDetails(run({ billing: undefined, creditsUsed: 3, model: 'gpt-5.6-luna' }))).toEqual({ text: 'credits' });
    expect(modelDetails(run({ billing: undefined, creditsUsed: 0, model: 'gpt-5.6-luna' }))).toEqual({ text: 'Not recorded' });
  });

  it('an own-key run names its model and effort, the user chose them', () => {
    expect(modelDetails(run({ billing: 'byok', model: 'gpt-5-mini', effort: 'low' })))
      .toEqual({ model: 'gpt-5-mini', text: ', effort low, your own key' });
    expect(shown({ billing: 'byok', model: 'gpt-5-mini', effort: 'off' })).toBe('gpt-5-mini, your own key');
    expect(shown({ billing: 'mock', model: 'mock-1', effort: 'medium' })).toBe('mock-1, effort medium, mock provider');
    expect(shown({ billing: 'byok', model: undefined })).toBe('Not recorded');
  });

  it('an own-key run says whose key it used, when it recorded that', () => {
    expect(shown({ billing: 'byok', model: 'gpt-5.4-mini', effort: 'low', provider: 'openai' }))
      .toBe('gpt-5.4-mini, effort low, your own OpenAI key');
  });

  it('in every language, a credits run shows no model id', () => {
    for (const lang of LANGS) {
      useDictionary(lang, DICTIONARIES[lang]);
      const { model, text } = modelDetails(run({ billing: 'hosted', model: 'gpt-5.6-luna', effort: 'high' }));
      expect(model).toBeUndefined();
      expect(text).toBe(DICTIONARIES[lang]['tasks.run.hosted']);
    }
    useDictionary('en', en);
  });
});

describe('costLabel (the unit the user pays in)', () => {
  it('credits on hosted, tokens and dollars on your own key', () => {
    expect(costLabel(run({ billing: 'hosted', creditsUsed: 1234 }))).toBe('1,234 credits');
    expect(costLabel(run({ billing: 'byok', tokens: 18_240, costUsd: 0.00412 }))).toBe('18k tokens · $0.0041');
    expect(costLabel(run({ billing: 'mock', tokens: 900 }))).toBe('900 tokens · mock');
  });

  it('a model with no known price shows its tokens and no amount', () => {
    expect(costLabel(run({ billing: 'byok', tokens: 18_240, unpriced: true }))).toBe('18k tokens');
  });

  it('shows credits whole, however exact the charge was', () => {
    const cost = (creditsUsed: number) => costLabel(run({ billing: 'hosted', creditsUsed }));
    expect(cost(8.326)).toBe('8 credits');
    expect(cost(1.292)).toBe('1 credit');
    expect(cost(0.558)).toBe('1 credit');
    expect(cost(0.46)).toBe('<1 credit'); // charged, so not "0"
    expect(cost(0)).toBe('0 credits');
    expect(costLabel(run({ billing: undefined, creditsUsed: 30.4 }))).toBe('30 credits');
  });

  it('shows a balance whole too, below zero included', () => {
    expect([3001.674, 1.674, 0.2, 0, -0.3, -3.2].map(formatCredits)).toEqual(['3,002', '2', '<1', '0', '0', '-3']);
  });

  it('falls back to credits for runs recorded before billing was stored', () => {
    expect(costLabel(run({ billing: undefined, creditsUsed: 30 }))).toBe('30 credits');
    expect(costLabel(run({ billing: undefined, creditsUsed: 0 }))).toBe('—');
  });

  it('formats small numbers without false precision', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(9_400)).toBe('9.4k');
    expect(formatUsd(0)).toBe('$0');
    expect(formatUsd(1.234)).toBe('$1.23');
  });
});

describe('stepsLabel', () => {
  it('shows the limit, or just the count when there is none', () => {
    expect(stepsLabel(run({ stepCount: 9, maxSteps: 50 }))).toBe('9 of 50');
    expect(stepsLabel(run({ stepCount: 31, maxSteps: 0 }))).toBe('31');
  });
});

describe('summarizeRuns', () => {
  it('counts completed of finished and takes medians from completed runs only', () => {
    const runs = [
      run({ id: 'a', creditsUsed: 10, startedAt: 0, endedAt: 60_000, costUsd: 0.01, tokens: 1000 }),
      run({ id: 'b', creditsUsed: 30, startedAt: 0, endedAt: 120_000, costUsd: 0.03, tokens: 3000 }),
      run({ id: 'c', creditsUsed: 20, startedAt: 0, endedAt: 90_000, costUsd: 0.02, tokens: 2000 }),
      run({ id: 'd', state: 'stopped:stuck', creditsUsed: 500, endedAt: 999_000 }),
      run({ id: 'e', state: 'running', endedAt: undefined }),
    ];
    const s = summarizeRuns(runs);
    expect(s).toMatchObject({ total: 5, finished: 4, completed: 3 });
    expect(s.medianCredits).toBe(20);
    expect(s.medianDurationMs).toBe(90_000);
    expect(s.medianUsd).toBe(0.02);
    expect(s.medianTokens).toBe(2000);
    expect(s.lastCompletedAt).toBe(120_000);
  });

  it('averages the middle pair for an even count, and is empty for no runs', () => {
    expect(summarizeRuns([run({ creditsUsed: 10 }), run({ creditsUsed: 20 })]).medianCredits).toBe(15);
    const empty = summarizeRuns([]);
    expect(empty.total).toBe(0);
    expect(empty.medianCredits).toBeUndefined();
    expect(empty.lastCompletedAt).toBeUndefined();
  });
});

describe('stepStats', () => {
  const step = (over: Partial<Step>): Step => ({ runId: 'r', n: 1, ts: 0, tier: 2, kind: 'action', verb: 'Clicked', ...over });
  it('counts screenshots, retries, blocks and approvals', () => {
    const steps = [
      step({}),
      step({ kind: 'info', verb: 'Escalated to a screenshot' }),
      step({ kind: 'failure', verb: 'Retried' }),
      step({ kind: 'failure', verb: 'Retried' }),
      step({ kind: 'failure', verb: 'Blocked' }),
    ];
    const gates = [{ status: 'approved' }, { status: 'stopped' }] as Gate[];
    expect(stepStats(steps, gates)).toEqual({
      screenshots: 1, retries: 2, blocked: 1, approvalsAsked: 2, approvalsGiven: 1, approvalsRefused: 1,
    });
  });
});
