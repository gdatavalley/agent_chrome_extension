// Shared UI helpers: Dexie live queries, meter formatting, time formatting.
// All copy follows UI spec §14 (sentence case, contractions, no "successfully").
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_LLM_MODE, effectiveMode } from '../shared/build';
import { db, getSetting } from '../memory/db';
import { planAllowance, type BillingTier, type MeterStats, type Run, type Step, type Task } from '../shared/types';
import { formatNumber, locale, t } from '../i18n/core';

export { useLiveQuery };
export { db };

export function useRun(runId: string | undefined): Run | undefined {
  return useLiveQuery(() => (runId ? db.runs.get(runId) : undefined), [runId]);
}

export function useRunSteps(runId: string | undefined): Step[] | undefined {
  return useLiveQuery(
    async () => (runId ? db.steps.where('runId').equals(runId).sortBy('id') : []),
    [runId],
  );
}

export function useTasks(): Task[] | undefined {
  return useLiveQuery(() => db.tasks.orderBy('createdAt').toArray(), []);
}

export function useRuns(): Run[] | undefined {
  return useLiveQuery(() => db.runs.toArray(), []);
}

export function useMeter(): MeterStats | undefined {
  return useLiveQuery(() => db.meter.get('local'), []);
}

export function relTime(ts: number | undefined): string {
  if (!ts) return t('time.neverRun');
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return t('time.justNow');
  const m = Math.round(s / 60);
  if (m < 60) return t('time.minutesAgo', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return t('time.hoursAgo', { n: h });
  const d = Math.round(h / 24);
  return d === 1 ? t('time.yesterday') : t('time.daysAgo', { n: d });
}

export function duration(startedAt: number, endedAt?: number): string {
  const s = Math.max(0, Math.round(((endedAt ?? Date.now()) - startedAt) / 1000));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m === 0 ? t('duration.seconds', { s: sec }) : t('duration.minutes', { m, s: String(sec).padStart(2, '0') });
}

// "19 Dec" — the run history's date voice ("19 dic", "19. Dez.").
export function dayMonth(ts: number): string {
  return new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// "Today 14:02", "Yesterday 18:05", "16 Dec 09:12".
export function shortWhen(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const t0 = startOfToday.getTime();
  if (ts >= t0) return t('time.todayAt', { time: hhmm(d) });
  if (ts >= t0 - 86_400_000) return t('time.yesterdayAt', { time: hhmm(d) });
  return t('time.dateAt', { date: dayMonth(ts), time: hhmm(d) });
}

// "11:40" today, "16 Dec" otherwise — for a card's one-line summary.
export function compactWhen(ts: number, now = Date.now()): string {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  return ts >= startOfToday.getTime() ? hhmm(new Date(ts)) : dayMonth(ts);
}

export function clockTime(ts: number): string {
  const d = new Date(ts);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

// The meter label always carries a plain-language estimate from the user's
// own rolling average (UI §5, §5.1). Before 3 completed runs, fall back to
// the spec's typical-task figure (46 credits) and soften the wording.
export function tasksLeftEstimate(creditsRemaining: number, meter: MeterStats | undefined): string {
  const avg = meter && meter.completedRuns >= 3 && meter.ewmaCredits > 0 ? meter.ewmaCredits : 46;
  const n = Math.max(0, Math.round(creditsRemaining / avg / 5) * 5); // never false precision
  return meter && meter.completedRuns >= 3
    ? t('credits.estimateAbout', { n: formatNumber(n) })
    : t('credits.estimateRoughly', { n: formatNumber(n) });
}

// Credits are billed to the thousandth. One decimal under 100 keeps a small
// balance (the 10-credit trial) visibly moving; whole numbers above that.
export function formatCredits(n: number): string {
  const f = Math.abs(n) < 100 ? 10 : 1;
  return formatNumber(Math.round(n * f) / f);
}

// Billing context, read once and shared by every meter surface so the panel,
// the Tasks header and Spending can never disagree about what tier you're on.
export function useBilling(): { mode: BillingTier; plan: string; remaining: number; allowance: number } {
  const mode = useLiveQuery(async () => effectiveMode(await getSetting<string | null>('llm.mode', null)), []);
  const plan = useLiveQuery(() => getSetting<string>('entitlement.plan', 'trial'), []);
  const remaining = useLiveQuery(() => getSetting<number | null>('entitlement.creditsRemaining', null), []);
  const resolvedPlan = plan ?? 'trial';
  const allowance = planAllowance(resolvedPlan);
  return {
    mode: mode ?? DEFAULT_LLM_MODE,
    plan: resolvedPlan,
    remaining: remaining ?? allowance,
    allowance,
  };
}

// UI §5: at >85% consumed the label gains a second line rather than recolouring
// the bar — the palette's one colour is reserved for gates and the ! badge.
export function creditHeadline(remaining: number, allowance: number): string {
  return t('credits.headline', { remaining: formatCredits(remaining), allowance: formatCredits(allowance) });
}

export function creditSubline(
  remaining: number,
  allowance: number,
  meter: MeterStats | undefined,
): string {
  const used = allowance - remaining;
  if (allowance > 0 && used / allowance > 0.85) return t('credits.low');
  return tasksLeftEstimate(remaining, meter);
}

export { EVERY_DAY, WEEKDAYS, sameDays, scheduleLabel } from '../shared/schedule';
