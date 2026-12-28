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

// Which mark a column writes decimals with: "96,40" on an Italian page is
// 96.4, "1,234" on an English one is 1234. One value can't always tell, so the
// whole column is asked. Null when it can't tell either ("1,859" next to
// "1,799": thousands of likes, or euros a litre?).
function decimalMark(values: readonly string[]): ',' | '.' | null {
  const sure = new Set<',' | '.'>();
  const likely = new Set<',' | '.'>();
  const other = (mark: ',' | '.') => (mark === ',' ? '.' : ',');
  const whole = values.some((v) => /^-?\d{1,3}$/.test(v));
  for (const v of values) {
    const marks = v.match(/[.,]/g) as Array<',' | '.'> | null;
    if (!marks) continue;
    const last = marks[marks.length - 1]!;
    if (new Set(marks).size === 2) sure.add(last); // 1.234,56
    else if (marks.length > 1) sure.add(other(last)); // 1.234.567
    else {
      const [before = '', after = ''] = v.replace('-', '').split(last);
      if (after.length !== 3 || before === '0' || before.length > 3) sure.add(last); // 96,40
      else if (before.length > 1 || whole) likely.add(other(last)); // 12,034, or 1,234 next to 987
    }
  }
  const found = sure.size > 0 ? sure : likely;
  return found.size === 1 ? [...found][0]! : null;
}

// The cells of one column in the Excel file. Numbers become numbers when it is
// certain what they say; anything else stays the text the page showed: "1.2K",
// a code like 00123, and digits past what Excel can hold.
export function excelColumn(kind: string, values: ReadonlyArray<string | undefined>): Array<string | number | null> {
  const text = values.map((v) => (v == null || v === '' ? null : v));
  if (kind !== 'number') return text;
  const plain = (v: string) => v.trim().replace(/(\d)[\s\u00a0\u202f](?=\d{3}(\D|$))/g, '$1'); // 1 280,00
  const isNumber = (v: string) => /^-?\d[\d.,]*$/.test(v) && !/^-?0\d/.test(v) && v.replace(/\D/g, '').length <= 15;
  const mark = decimalMark(text.filter((v) => v != null).map(plain).filter(isNumber));
  return text.map((v) => {
    if (v == null) return null;
    const p = plain(v);
    if (!isNumber(p) || (mark == null && /[.,]/.test(p))) return v;
    const n = mark === ',' ? p.replace(/\./g, '').replace(',', '.') : p.replace(/,/g, '');
    return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : v;
  });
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
