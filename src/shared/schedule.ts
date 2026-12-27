// Schedule wording and the presets Compose offers. Pure.
import type { Task } from './types';
import { language, locale, t, type Key } from '../i18n/core';

// Day lists, 0 = Sunday. The scheduler already takes any list of days.
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAYS = [1, 2, 3, 4, 5];

export function sameDays(a: number[], b: number[]): boolean {
  const x = [...new Set(a)].sort();
  const y = [...new Set(b)].sort();
  return x.length === y.length && x.every((d, i) => d === y[i]);
}

// Compose's day picker: a preset, one weekday ('0'–'6'), or 'custom' for a
// list it can't build (kept as it was).
export type DayChoice = 'every' | 'weekdays' | 'custom' | '0' | '1' | '2' | '3' | '4' | '5' | '6';

export function dayChoice(days: number[] | undefined): DayChoice {
  if (!days || days.length === 0) return '1';
  if (sameDays(days, EVERY_DAY)) return 'every';
  if (sameDays(days, WEEKDAYS)) return 'weekdays';
  if (days.length === 1 && days[0]! >= 0 && days[0]! <= 6) return String(days[0]) as DayChoice;
  return 'custom';
}

export function daysFor(choice: DayChoice, custom: number[]): number[] {
  if (choice === 'every') return EVERY_DAY;
  if (choice === 'weekdays') return WEEKDAYS;
  if (choice === 'custom') return custom;
  return [Number(choice)];
}

export function scheduleLabel(task: Pick<Task, 'schedule'>): string {
  if (!task.schedule) return t('schedule.manual');
  const { days: list, time } = task.schedule;
  if (sameDays(list, EVERY_DAY)) return t('schedule.everyDay', { time });
  if (sameDays(list, WEEKDAYS)) return t('schedule.weekdays', { time });
  // Day names are written to stand alone (a menu option, the start of the
  // label). Later in a list they start lower-case, except in English:
  // "Le lundi, le mercredi", "Montags, mittwochs".
  const days = list
    .map((d, i) => {
      const name = t(`schedule.day${d}` as Key);
      return i > 0 && language() !== 'en' ? name.charAt(0).toLocaleLowerCase(locale()) + name.slice(1) : name;
    })
    .join(', ');
  return t('schedule.days', { days, time });
}

// The first time after `after` that the schedule falls on, in the computer's
// own time zone. Counted in calendar days, so it stays at 09:00 when the
// clocks change. Null for a list with no days in it.
export function nextOccurrence({ days, time }: NonNullable<Task['schedule']>, after: number): number | null {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const start = new Date(after);
  for (let i = 0; i <= 7; i++) {
    const at = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, h, m);
    if (at.getTime() > after && days.includes(at.getDay())) return at.getTime();
  }
  return null;
}
