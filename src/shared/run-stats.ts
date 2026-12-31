// How a run reads in the run history: its outcome label, its cost in the unit
// the user pays in, and the summary figures across an automation's runs.
// Pure — the Tasks tab, Settings › Runs and the tests all share one wording.
import { isTerminal, type Gate, type Run, type Step } from './types';
import { KEY_PROBLEM } from '../llm/paused';
import { isProviderId, PROVIDERS } from '../llm/providers';
import { formatNumber, locale, t, tn, type Key } from '../i18n/core';

// The loop writes this when the step cap stops a run (loop.ts).
export const STEP_LIMIT_PREFIX = 'Stopped after ';
export const CREDIT_CAP_NOTE = 'Hit the per-run credit cap.';

// A completed run that never escalated past tier 1 replayed a remembered path
// end to end; the model only wrote the result.
export function wasReplayed(run: Run): boolean {
  return run.state === 'complete' && run.tier === 1;
}

export function outcomeKey(run: Run): Key {
  switch (run.state) {
    case 'complete': return wasReplayed(run) ? 'outcome.replayed' : 'outcome.completed';
    case 'stopped:stuck': return 'outcome.stuck';
    case 'stopped:user': return 'outcome.byUser';
    case 'stopped:cap':
      if (run.error?.startsWith(STEP_LIMIT_PREFIX)) return 'outcome.stepLimit';
      if (run.error === CREDIT_CAP_NOTE) return 'outcome.creditCap';
      return 'outcome.error';
    case 'paused:gate': return 'outcome.gate';
    case 'paused:detached': return 'outcome.detached';
    case 'paused:credits': return 'outcome.credits';
    case 'paused:auth': return isKeyProblem(run) ? 'outcome.key' : 'outcome.auth';
    case 'paused:licence': return 'outcome.licence';
    case 'paused:input': return 'outcome.input';
    case 'queued':
      return run.error?.startsWith('no-access:') ? 'outcome.blocked' : 'outcome.starting';
    default: return 'outcome.working';
  }
}

export const outcomeLabel = (run: Run): string => t(outcomeKey(run));

// Nothing more happens until the user does something.
export function isWaitingOnUser(run: Run): boolean {
  return run.state.startsWith('paused:') || (run.state === 'queued' && !!run.error?.startsWith('no-access:'));
}

// Paused until the user pays, signs in or fixes their key.
export function needsAccount(run: Run): boolean {
  return run.state === 'paused:credits' || run.state === 'paused:licence' || run.state === 'paused:auth';
}

// paused:auth because of the user's own key rather than their sign-in.
export function isKeyProblem(run: Run): boolean {
  return run.state === 'paused:auth' && !!run.error?.startsWith(KEY_PROBLEM);
}

export function isLive(run: Run): boolean {
  return !isTerminal(run.state) && run.state !== 'paused:input';
}

export function formatTokens(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

// Dollars in the reader's format: "$1.50" in English, "1,50 $" in German.
export function formatUsd(usd: number): string {
  if (usd === 0) return money(0, 0);
  if (usd < 0.01) return money(usd, 4);
  return money(usd, 2);
}

// Always two decimals: prices and the month's running total.
export function formatUsdFixed(usd: number): string {
  return money(usd, 2);
}

function money(usd: number, digits: number): string {
  return usd.toLocaleString(locale(), {
    style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
}

// Credits are billed to the thousandth and always shown whole, everywhere. An
// amount that would round to nothing reads "<1", so it never looks free.
export function formatCredits(n: number): string {
  if (n > 0 && n < 0.5) return `<${formatNumber(1)}`;
  return formatNumber(Math.round(n) || 0); // || 0: no "-0"
}

export function creditsLabel(n: number): string {
  return tn('cost.credits', n > 0 ? Math.max(1, Math.round(n)) : 0, { n: formatCredits(n) });
}

// Cost in the unit the user pays in for that run: credits on hosted, tokens and
// dollars on their own key. Mock runs cost nothing real, so they say so.
export function costLabel(run: Run): string {
  const tokens = run.tokens ?? 0;
  switch (run.billing) {
    case 'hosted': return creditsLabel(run.creditsUsed);
    // A model without a known price shows its tokens only, never a guess.
    case 'byok': return run.unpriced
      ? t('cost.tokens', { tokens: formatTokens(tokens) })
      : t('cost.byok', { tokens: formatTokens(tokens), usd: formatUsd(run.costUsd ?? 0) });
    case 'mock': return t('cost.mock', { tokens: formatTokens(tokens) });
    default:
      // Runs recorded before billing was stored on the run.
      return run.creditsUsed > 0 ? creditsLabel(run.creditsUsed) : '—';
  }
}

const EFFORT_KEYS = { low: 'options.models.effortLow', medium: 'options.models.effortMedium', high: 'options.models.effortHigh' } as const;

function effortText(effort: string): string {
  return effort in EFFORT_KEYS ? t(EFFORT_KEYS[effort as keyof typeof EFFORT_KEYS]) : effort;
}

// "Model and billing" in a run's details: the model id (shown in mono), then
// the rest, e.g. "gpt-5-mini" + ", effort low, your own OpenAI key". A credits
// run shows neither model nor effort, because readable text never names the
// company behind our credits (PROJECT.md rule 13). Decided here, when shown,
// so runs recorded before the rule are covered too. Only own-key and mock
// runs name their model; a run recorded before billing was stored counts as
// credits when it spent credits, as in costLabel().
export function modelDetails(run: Run): { model?: string; text: string } {
  const billing = run.billing ?? (run.creditsUsed > 0 ? 'hosted' : undefined);
  if (billing === 'hosted') return { text: t('tasks.run.hosted') };
  if (!run.model || !billing) return { text: t('tasks.run.notRecorded') };
  const effort = run.effort && run.effort !== 'off' ? `, ${t('tasks.run.effort', { effort: effortText(run.effort) })}` : '';
  if (billing !== 'byok') return { model: run.model, text: `${effort}, ${t('tasks.run.mock')}` };
  // Own key: whose key, for runs that recorded it.
  const own = run.provider && isProviderId(run.provider)
    ? t('tasks.run.byokProvider', { provider: PROVIDERS[run.provider].name })
    : t('tasks.run.byok');
  return { model: run.model, text: `${effort}, ${own}` };
}

export function stepsLabel(run: Run): string {
  return run.maxSteps > 0 ? t('count.stepsOfMax', { n: run.stepCount, max: run.maxSteps }) : String(run.stepCount);
}

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export interface RunSummary {
  total: number;
  finished: number;
  completed: number;
  medianDurationMs?: number; // completed runs only
  medianCredits?: number;
  medianUsd?: number;
  medianTokens?: number;
  lastCompletedAt?: number;
}

// Figures across one automation's runs. Medians come from completed runs only,
// so one runaway failure doesn't make a cheap automation look expensive.
export function summarizeRuns(runs: readonly Run[]): RunSummary {
  const finished = runs.filter((r) => isTerminal(r.state));
  const completed = finished.filter((r) => r.state === 'complete');
  return {
    total: runs.length,
    finished: finished.length,
    completed: completed.length,
    medianDurationMs: median(
      completed.filter((r) => r.endedAt != null).map((r) => r.endedAt! - r.startedAt),
    ),
    medianCredits: median(completed.map((r) => r.creditsUsed)),
    medianUsd: median(completed.filter((r) => r.costUsd != null).map((r) => r.costUsd!)),
    medianTokens: median(completed.filter((r) => r.tokens != null).map((r) => r.tokens!)),
    lastCompletedAt: completed.reduce<number | undefined>(
      (latest, r) => (r.endedAt != null && (latest == null || r.endedAt > latest) ? r.endedAt : latest),
      undefined,
    ),
  };
}

export interface StepStats {
  screenshots: number; // escalations to tier 3
  retries: number;
  blocked: number; // read-only or site-allowlist blocks
  approvalsAsked: number;
  approvalsGiven: number;
  approvalsRefused: number;
}

export function stepStats(steps: readonly Step[], gates: readonly Gate[] = []): StepStats {
  return {
    screenshots: steps.filter((s) => s.kind === 'info' && s.verb === 'Escalated to a screenshot').length,
    retries: steps.filter((s) => s.kind === 'failure' && s.verb === 'Retried').length,
    blocked: steps.filter((s) => s.kind === 'failure' && s.verb === 'Blocked').length,
    approvalsAsked: gates.length,
    approvalsGiven: gates.filter((g) => g.status === 'approved').length,
    approvalsRefused: gates.filter((g) => g.status === 'stopped').length,
  };
}
