// CSV export, written here rather than by a library: it is a few lines, and
// the formula guard matters. The Excel and ZIP exports load their libraries
// only on the data page (src/ui/DataTable.tsx).
import { locale as currentLocale, type Lang } from '../i18n/core';

// A cell starting with = + - @ is run as a formula by spreadsheet apps, which
// lets a page that the agent read put a formula in the user's spreadsheet.
// Prefix those with an apostrophe. Plain numbers ("-12.5") are left alone.
export function guardFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value) && !/^[-+]?\d[\d.,]*$/.test(value)) return `'${value}`;
  return value;
}

export function csvCell(value: string | undefined, delimiter = ','): string {
  const s = guardFormula(value ?? '');
  const quote = s.includes(delimiter) || /["\r\n]/.test(s);
  return quote ? `"${s.replace(/"/g, '""')}"` : s;
}

// Excel splits a CSV on the list separator of the PC's region: a comma in
// English, a semicolon where the decimal mark is a comma (Italy, France,
// Spain, Germany, Portugal). Follow the language the user chose.
export function csvDelimiter(lang: Lang): ',' | ';' {
  return lang === 'en' ? ',' : ';';
}

// "1,234" and "-12.5" become numbers in Excel; "1.2K" and empty cells don't.
export function excelValue(kind: string, value: string | undefined): string | number | null {
  if (value == null || value === '') return null;
  if (kind === 'number') {
    const n = value.replace(/,/g, '');
    if (/^-?\d+(\.\d+)?$/.test(n)) return Number(n);
  }
  return value;
}

// Pages often put machine dates in `datetime` attributes
// ("2026-11-05T09:00:00Z"). On screen they read as "5 Nov 2026, 09:00" (or
// "5 Nov" when short); exports keep the value as collected. Anything that
// isn't an ISO date is shown as is.
export function dateLabel(value: string, short = false, locale: string = currentLocale()): string {
  const m = /^(\d{4}-\d{2}-\d{2})(T(\d{2}:\d{2}))?/.exec(value.trim());
  if (!m) return value;
  const t = Date.parse(value.trim());
  if (Number.isNaN(t)) return value;
  const d = new Date(t);
  // A bare date parses as UTC midnight: format it in UTC, or it shows as the
  // day before anywhere west of Greenwich.
  const zone = m[2] ? {} : { timeZone: 'UTC' };
  const day = d.toLocaleDateString(locale, short ? { day: 'numeric', month: 'short', ...zone } : { day: 'numeric', month: 'short', year: 'numeric', ...zone });
  const hasTime = !!m[2] && m[3] !== '00:00';
  return short || !hasTime ? day : `${day}, ${d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`;
}

// The latest run's rows count as new, unless every row came from it: a table
// that has only had its first run has nothing to compare against.
export function newRows(rows: ReadonlyArray<{ runId: string; collectedAt: number }>): { runId: string | null; count: number; at: number | null } {
  if (rows.length === 0) return { runId: null, count: 0, at: null };
  const latest = rows.reduce((a, b) => (b.collectedAt > a.collectedAt ? b : a));
  const count = rows.filter((r) => r.runId === latest.runId).length;
  if (count === rows.length) return { runId: null, count: 0, at: latest.collectedAt };
  return { runId: latest.runId, count, at: latest.collectedAt };
}

export interface ExportColumn {
  id: string;
  name: string;
}

// UTF-8 with a byte-order mark, so Excel reads accents correctly; CRLF line
// endings, as RFC 4180 asks.
export function toCsv(
  columns: ExportColumn[],
  rows: Array<{ values: Record<string, string> }>,
  delimiter: ',' | ';' = ',',
): string {
  const lines = [
    columns.map((c) => csvCell(c.name, delimiter)).join(delimiter),
    ...rows.map((r) => columns.map((c) => csvCell(r.values[c.id], delimiter)).join(delimiter)),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// "Posts by Jane" on 25 Dec 2026 → posts-by-jane-2026-12-25.csv
export function exportFileName(title: string, ext: string, date: Date = new Date()): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '') || 'data';
  const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `${base}-${day}.${ext}`;
}
