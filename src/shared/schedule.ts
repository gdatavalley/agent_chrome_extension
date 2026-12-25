// Schedule wording and the presets Compose offers. Pure.
import type { Task } from './types';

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
  if (!task.schedule) return 'manual';
  const { days: list, time } = task.schedule;
  if (sameDays(list, EVERY_DAY)) return `Every day ${time}`;
  if (sameDays(list, WEEKDAYS)) return `Weekdays ${time}`;
  const days = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  return `${list.map((d) => days[d]).join(', ')} ${time}`;
}
