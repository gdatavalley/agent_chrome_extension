// Shared UI helpers: Dexie live queries, meter formatting, time formatting.
// All copy follows UI spec §14 (sentence case, contractions, no "successfully").
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { DEFAULT_LLM_MODE, effectiveMode } from '../shared/build';
import { db } from '../memory/db';
import { fetchOffers, refreshEntitlementSnapshot } from '../llm/entitlement';
import { DEFAULT_OFFERS, type Offers } from '../shared/offers';
import { planAllowance, type BillingTier, type MeterStats, type Run, type Step, type Task } from '../shared/types';
import { creditsLabel, formatCredits } from '../shared/run-stats';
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

// The meter label carries a plain-language estimate from the user's own
// rolling average (UI §5, §5.1). Before 3 completed runs, fall back to the
// spec's typical-task figure (46 credits) and soften the wording. Under five
// tasks the rounded figure would say "0 more", so there is no estimate.
export function tasksLeftEstimate(creditsRemaining: number, meter: MeterStats | undefined): string {
  const avg = meter && meter.completedRuns >= 3 && meter.ewmaCredits > 0 ? meter.ewmaCredits : 46;
  const n = Math.max(0, Math.round(creditsRemaining / avg / 5) * 5); // never false precision
  if (n === 0) return '';
  return meter && meter.completedRuns >= 3
    ? t('credits.estimateAbout', { n: formatNumber(n) })
    : t('credits.estimateRoughly', { n: formatNumber(n) });
}

// Billing context, read once and shared by every meter surface so the panel,
// the Tasks header and Spending can never disagree about what tier you're on.
export interface Billing {
  loaded: boolean; // false for the moment before the settings are read
  mode: BillingTier;
  plan: string;
  credits: number;
  signedIn: boolean;
  licence: boolean; // may run on their own key
  freeRun: boolean; // own key: the one free run is still there
}

// The tokens themselves are encrypted (llm/session.ts); signedIn only says
// whether there are any. A refresh token left in the clear by an earlier
// version counts until the update encrypts it.
const BILLING_KEYS = [
  'llm.mode', 'entitlement.plan', 'entitlement.creditsRemaining', 'entitlement.signedIn',
  'entitlement.licence', 'entitlement.freeRun', 'entitlement.refreshToken',
];

export function useBilling(): Billing {
  const values = useLiveQuery(
    async () => (await db.settings.bulkGet(BILLING_KEYS)).map((row) => row?.value),
    [],
  );
  const [mode, storedPlan, credits, signedIn, licence, freeRun, oldRefresh] = values ?? [];
  const plan = (storedPlan as string | undefined) ?? 'trial';
  return {
    loaded: values != null,
    mode: values ? effectiveMode(mode as string | null | undefined) : DEFAULT_LLM_MODE,
    plan,
    credits: (credits as number | null | undefined) ?? planAllowance(plan),
    signedIn: signedIn === true || !!oldRefresh,
    licence: licence === true,
    freeRun: freeRun !== false,
  };
}

// The stored balance is a copy of our server's. Ask again whenever a page
// that shows it opens or comes back into view, e.g. from the checkout tab.
export function useFreshBalance(): void {
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void refreshEntitlementSnapshot().catch(() => {});
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, []);
}

export function useOffers(): Offers {
  const [offers, setOffers] = useState(DEFAULT_OFFERS);
  useEffect(() => {
    void fetchOffers().then((o) => { if (o) setOffers(o); }).catch(() => {});
  }, []);
  return offers;
}

// "2 of 10 credits" on the free ones, "3,002 credits" once bought: a pack is
// no ceiling, since a second one adds to it. The last call of a run may take
// the balance just under zero, which reads as none left.
export function creditHeadline({ plan, credits }: Pick<Billing, 'plan' | 'credits'>): string {
  const left = Math.max(0, credits);
  return plan === 'trial'
    ? t('credits.headline', { remaining: formatCredits(left), allowance: formatCredits(planAllowance(plan)) })
    : creditsLabel(left);
}

// UI §5: at >85% consumed the label gains a second line rather than recolouring
// the bar — the palette's one colour is reserved for gates and the ! badge.
// Empty when there is nothing useful to add.
export function creditSubline(
  { plan, credits }: Pick<Billing, 'plan' | 'credits'>,
  meter: MeterStats | undefined,
): string {
  if (credits <= 0) return t('credits.none');
  if (credits / planAllowance(plan) < 0.15) return t('credits.low');
  return tasksLeftEstimate(credits, meter);
}

export function meterFraction({ plan, credits }: Pick<Billing, 'plan' | 'credits'>): number {
  return Math.min(1, Math.max(0, credits / planAllowance(plan)));
}

export { EVERY_DAY, WEEKDAYS, sameDays, scheduleLabel } from '../shared/schedule';
