// Collect data: the pure parts. Repeats, the stop rule, health checks,
// recipes, exports, the site reminder, the conversation limit, schedules.
import { describe, expect, it } from 'vitest';
import { DEFAULT_COLLECT_LIMITS, hashValues, normaliseKey, rowKey, RowCollector } from '../src/collect/dedupe';
import { checkHealth, fillRates, goldenFrom } from '../src/collect/health';
import { csvCell, dateLabel, excelColumn, exportFileName, guardFormula, newRows, toCsv } from '../src/collect/export';
import { firstRestricted, restrictedReminder, restrictedSite } from '../src/collect/restricted';
import { conversationUsage, formatTokens } from '../src/collect/limit';
import { alignColumnIds, buildRecipe, initialColumns, keyOptions, labelNames, pickKey, repairRecipe, visibleColumns } from '../src/collect/recipe';
import { dayChoice, daysFor, EVERY_DAY, scheduleLabel, WEEKDAYS } from '../src/shared/schedule';
import { conversationLimit, DEFAULT_GUARDRAILS, type Candidate } from '../src/shared/types';

const post = (n: number, extra: Record<string, string> = {}) => ({
  link: `https://site.example/posts/${n}?utm_source=feed`,
  text: `Post ${n}`,
  ...extra,
});

describe('normaliseKey', () => {
  it('ignores tracking parameters, the fragment and a trailing slash', () => {
    expect(normaliseKey('https://site.example/posts/1/?trk=a&utm_medium=b#comments'))
      .toBe(normaliseKey('https://site.example/posts/1'));
  });

  it('keeps parameters that select the item', () => {
    expect(normaliseKey('https://site.example/item?id=1')).not.toBe(normaliseKey('https://site.example/item?id=2'));
    expect(normaliseKey('https://s.example/a?b=2&a=1')).toBe(normaliseKey('https://s.example/a?a=1&b=2'));
  });

  it('compares text without case or spacing differences', () => {
    expect(normaliseKey('  INV-2026  0712 ')).toBe('inv-2026 0712');
  });
});

describe('rowKey', () => {
  it('uses the key column when it has a value', () => {
    expect(rowKey(post(1), 'link')).toBe('https://site.example/posts/1');
  });

  it('falls back to a hash of every value, stable across column order', () => {
    const k = rowKey({ a: 'x', b: 'y' }, null);
    expect(k).toMatch(/^h:[0-9a-f]{8}$/);
    expect(k).toBe(hashValues({ b: 'y', a: 'x' }));
    expect(rowKey({ link: '', text: 't' }, 'link')).toMatch(/^h:/);
  });
});

describe('RowCollector', () => {
  const key = (n: number) => rowKey(post(n), 'link');

  it('collects new items until it sees three saved ones in a row', () => {
    const known = new Set([key(1), key(2), key(3), key(4)]);
    const c = new RowCollector(known, 'link');
    c.add([post(6), post(5), post(4), post(3), post(2), post(1)]);
    expect(c.rows().map((r) => r.values.text)).toEqual(['Post 6', 'Post 5']);
    expect(c.stopped).toBe('known');
  });

  it("doesn't stop on a pinned post that is already saved", () => {
    const known = new Set([key(100), key(1), key(2), key(3)]);
    const c = new RowCollector(known, 'link');
    c.add([post(100), post(5), post(4), post(3), post(2), post(1)]);
    expect(c.rows().map((r) => r.values.text)).toEqual(['Post 5', 'Post 4']);
    expect(c.stopped).toBe('known');
  });

  it('counts an item seen again while scrolling once, filling in what loaded late', () => {
    const c = new RowCollector(new Set(), 'link');
    c.add([post(2, { image: '' }), post(1)]);
    const r = c.add([post(2, { image: 'https://img/2.png' }), post(1), post(0)]);
    expect(r).toEqual({ added: 1, updated: 1 });
    expect(c.rows()).toHaveLength(3);
    expect(c.rows()[0]!.values.image).toBe('https://img/2.png');
    expect(c.stopped).toBeNull();
  });

  it('stops at the per-run cap', () => {
    const c = new RowCollector(new Set(), 'link', { ...DEFAULT_COLLECT_LIMITS, maxNew: 3 });
    c.add([post(1), post(2), post(3), post(4), post(5)]);
    expect(c.rows()).toHaveLength(3);
    expect(c.stopped).toBe('cap');
  });

  it('stops after two rounds that find nothing new', () => {
    const c = new RowCollector(new Set(), 'link');
    c.add([post(1)]);
    c.add([post(1)]);
    expect(c.stopped).toBeNull();
    c.add([post(1)]);
    expect(c.stopped).toBe('idle');
  });

  it('stops when time is up', () => {
    const c = new RowCollector(new Set(), 'link', DEFAULT_COLLECT_LIMITS, 0);
    c.add([post(1)], 31_000);
    expect(c.stopped).toBe('time');
  });
});

const fields = [
  { id: 'c1', name: 'Link', kind: 'link' as const, path: 'a', attr: 'href' as const },
  { id: 'c2', name: 'Text', kind: 'text' as const, path: 'p', attr: 'text' as const },
];

describe('health checks', () => {
  const golden = goldenFrom(
    [{ c1: 'a', c2: 'x' }, { c1: 'b', c2: 'y' }, { c1: 'c', c2: '' }, { c1: 'd', c2: 'z' }],
    fields,
  );

  it('measures how full each column is', () => {
    expect(golden).toEqual({ count: 4, fill: { c1: 1, c2: 0.75 } });
    expect(fillRates([], fields)).toEqual({ c1: 0, c2: 0 });
  });

  it('passes a page that still looks the same', () => {
    const rows = [{ c1: 'a', c2: 'x' }, { c1: 'b', c2: 'y' }, { c1: 'c', c2: '' }];
    expect(checkHealth({ fields, keyField: 'c1', golden }, rows)).toEqual({ ok: true });
  });

  it('fails when nothing is found', () => {
    expect(checkHealth({ fields, keyField: 'c1', golden }, [])).toMatchObject({ ok: false, reason: 'No items were found on the page.', reasonMsg: { key: 'health.noItems' } });
  });

  it('fails when the key column is mostly empty', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ c1: i === 0 ? '' : String(i), c2: 'x' }));
    expect(checkHealth({ fields, keyField: 'c1', golden }, rows).ok).toBe(true);
    rows[1]!.c1 = '';
    expect(checkHealth({ fields, keyField: 'c1', golden }, rows)).toMatchObject({ ok: false, reason: 'The Link column is empty on most items.', reasonMsg: { key: 'health.keyEmpty', params: { column: 'Link' } } });
  });

  it('fails when a column collapses compared with setup', () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({ c1: String(i), c2: i < 5 ? 'x' : '' }));
    expect(checkHealth({ fields, keyField: 'c1', golden }, rows)).toMatchObject({ ok: false, reason: 'The Text column is mostly empty now.', reasonMsg: { key: 'health.columnEmpty', params: { column: 'Text' } } });
  });
});

const cand: Candidate = {
  itemSelector: 'div.post',
  count: 10,
  fields: [
    { id: 'f1', kind: 'link', path: 'a.author', attr: 'href', fill: 1, unique: 1, samples: ['https://s/in/jane'] },
    { id: 'f2', kind: 'text', path: 'div.text', attr: 'text', fill: 1, unique: 1, samples: ['Hello'] },
    { id: 'f3', kind: 'image', path: 'img.pic', attr: 'src', fill: 0.5, unique: 1, samples: ['https://s/1.png'] },
    { id: 'f4', kind: 'video', path: 'video', attr: 'poster', fill: 0.2, unique: 1, samples: ['https://s/v.png'] },
    { id: 'f5', kind: 'link', path: 'a.permalink', attr: 'href', fill: 1, unique: 1, samples: ['https://s/p/1'] },
  ],
};

describe('recipes', () => {
  it('starts the picker from the model labels, with videos unticked', () => {
    const cols = initialColumns(cand, {
      list: 1, key: 'f5',
      fields: [{ field: 'f1', name: 'Author', keep: true }, { field: 'f2', name: 'Post', keep: true }, { field: 'f4', name: 'Clip', keep: true }],
    });
    expect(cols.map((c) => [c.name, c.keep])).toEqual([
      ['Author', true], ['Post', true], ['Image', true], ['Clip', false], ['Link', true],
    ]);
  });

  it('numbers confirmed columns and binds them to code-built paths', () => {
    const r = buildRecipe(cand, [{ field: 'f2', name: 'Post' }, { field: 'f5', name: 'Link' }], 'f5', 'https://s/feed');
    expect(r.fields).toEqual([
      { id: 'c1', name: 'Post', kind: 'text', path: 'div.text', attr: 'text' },
      { id: 'c2', name: 'Link', kind: 'link', path: 'a.permalink', attr: 'href' },
    ]);
    expect(r.keyField).toBe('c2');
    expect(r.golden).toEqual({ count: 10, fill: { c1: 1, c2: 1 } });
    expect(r.itemSelector).toBe('div.post');
  });

  it('keeps an unticked key as a hidden column, so repeats are still recognised', () => {
    const r = buildRecipe(cand, [{ field: 'f2', name: 'Post' }], 'f5', 'https://s/feed', { f5: 'Post link' });
    expect(r.keyField).toBe('c2');
    expect(r.fields[1]).toMatchObject({ id: 'c2', name: 'Post link', hidden: true });
    expect(visibleColumns(r)).toEqual([{ id: 'c1', name: 'Post', kind: 'text' }]);
  });

  it('replaces a key that is mostly empty or repeats with one that holds up', () => {
    // f3 is half empty; f1 (the author) repeats on the author's own feed.
    const authorRepeats = { ...cand, fields: cand.fields.map((f) => (f.id === 'f1' ? { ...f, unique: 0.2 } : f)) };
    expect(pickKey(authorRepeats, 'f3')).toBe('f5');
    expect(pickKey(authorRepeats, 'f1')).toBe('f5');
    expect(pickKey(authorRepeats, 'f5')).toBe('f5');
    const r = buildRecipe(authorRepeats, [{ field: 'f3', name: 'Image' }], 'f1', 'https://s/feed');
    expect(r.fields[r.fields.length - 1]).toMatchObject({ path: 'a.permalink', hidden: true });
  });

  it('never keys on a count, and has no key when nothing holds up', () => {
    const counts: Candidate = { itemSelector: 'li', count: 5, fields: [
      { id: 'f1', kind: 'number', path: 'b', attr: 'text', fill: 1, unique: 1, samples: ['12'] },
      { id: 'f2', kind: 'text', path: 'i', attr: 'text', fill: 1, unique: 0.4, samples: ['x'] },
    ] };
    expect(pickKey(counts, 'f1')).toBeNull();
    expect(buildRecipe(counts, [{ field: 'f2', name: 'T' }], 'f1', 'u').keyField).toBeNull();
  });

  it('repairs onto a changed page, keeping column ids', () => {
    const old = buildRecipe(cand, [{ field: 'f2', name: 'Post' }, { field: 'f5', name: 'Link' }], 'f5', 'https://s/feed');
    const changed: Candidate = {
      itemSelector: 'article.update',
      count: 12,
      fields: [
        { id: 'f1', kind: 'link', path: 'a.share', attr: 'href', fill: 1, unique: 1, samples: [] },
        { id: 'f2', kind: 'text', path: 'section.body', attr: 'text', fill: 0.9, unique: 1, samples: [] },
      ],
    };
    const fixed = repairRecipe(old, changed, {
      list: 1, fields: [{ field: 'f2', name: 'Post', keep: true }, { field: 'f1', name: 'link', keep: true }],
    }, 'https://s/feed');
    expect(fixed).not.toBeNull();
    expect(fixed!.itemSelector).toBe('article.update');
    expect(fixed!.fields.map((f) => [f.id, f.path])).toEqual([['c1', 'section.body'], ['c2', 'a.share']]);
    expect(fixed!.keyField).toBe('c2');
    expect(fixed!.golden.fill).toEqual({ c1: 0.9, c2: 1 });
  });

  it('gives up a repair when a visible column is missing', () => {
    const old = buildRecipe(cand, [{ field: 'f2', name: 'Post' }, { field: 'f5', name: 'Link' }], 'f5', 'https://s/feed');
    expect(repairRecipe(old, cand, { list: 1, fields: [{ field: 'f2', name: 'Post', keep: true }] }, 'u')).toBeNull();
  });
});

describe('CSV export', () => {
  it('guards cells a spreadsheet would run as formulas, not plain numbers', () => {
    expect(guardFormula('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`);
    expect(guardFormula('+39 333')).toBe(`'+39 333`);
    expect(guardFormula('@SUM(A1)')).toBe(`'@SUM(A1)`);
    expect(guardFormula('-12.5')).toBe('-12.5');
    expect(guardFormula('Hello')).toBe('Hello');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(undefined)).toBe('');
  });

  it('writes a header, one line per row, a BOM and CRLF', () => {
    const csv = toCsv([{ id: 'c1', name: 'Name' }, { id: 'c2', name: 'Città' }], [
      { values: { c1: 'Ada', c2: 'Torino' } },
      { values: { c1: '=1+1' } },
    ]);
    expect(csv).toBe('\uFEFFName,Città\r\nAda,Torino\r\n\'=1+1,\r\n');
  });

  it('names files after the table and the day', () => {
    expect(exportFileName('Posts by Jane — Città!', 'csv', new Date(2026, 11, 5))).toBe('posts-by-jane-citta-2026-12-05.csv');
    expect(exportFileName('***', 'xlsx', new Date(2026, 0, 1))).toBe('data-2026-01-01.xlsx');
  });
});

describe('restricted sites', () => {
  it('knows the sites and their subdomains, not lookalikes', () => {
    expect(restrictedSite('https://www.linkedin.com/in/jane/recent-activity/')).toBe('LinkedIn');
    expect(restrictedSite('https://twitter.com')).toBe('X');
    expect(restrictedSite('https://x.com/jane')).toBe('X');
    expect(restrictedSite('https://notlinkedin.com')).toBeNull();
    expect(restrictedSite('https://box.com')).toBeNull();
    expect(restrictedSite('not a url')).toBeNull();
  });

  it('finds the first one in a site list and words the reminder', () => {
    expect(firstRestricted(['https://acme.com', 'https://m.facebook.com'])).toBe('Facebook');
    expect(firstRestricted(['https://acme.com'])).toBeNull();
    expect(restrictedReminder('LinkedIn')).toBe(
      "Reminder: LinkedIn's terms prohibit automated data collection, and accounts that do it can be restricted.",
    );
  });
});

describe('conversation limit', () => {
  it('defaults to 500K, and older settings without it get the default', () => {
    expect(DEFAULT_GUARDRAILS.conversationTokenLimit).toBe(500_000);
    expect(conversationLimit({})).toBe(500_000);
    expect(conversationLimit({ conversationTokenLimit: 0 })).toBe(500_000);
    expect(conversationLimit({ conversationTokenLimit: 200_000 })).toBe(200_000);
  });

  it('warns at 80% and is over at the limit', () => {
    expect(conversationUsage(399_999, 500_000)).toMatchObject({ warn: false, over: false });
    expect(conversationUsage(400_000, 500_000)).toMatchObject({ warn: true, over: false, fraction: 0.8 });
    expect(conversationUsage(500_000, 500_000)).toMatchObject({ warn: true, over: true, fraction: 1 });
    expect(conversationUsage(900_000, 500_000).fraction).toBe(1);
    expect(conversationUsage(undefined, 500_000).used).toBe(0);
  });

  it('writes token counts the way the meter shows them', () => {
    expect(formatTokens(430_000)).toBe('430K');
    expect(formatTokens(500_000)).toBe('500K');
    expect(formatTokens(12_400)).toBe('12.4K');
    expect(formatTokens(1_250_000)).toBe('1.3M');
    expect(formatTokens(950)).toBe('950');
  });
});

describe('schedule labels', () => {
  it('names the presets', () => {
    expect(scheduleLabel({ schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: '09:00' } })).toBe('Every day 09:00');
    expect(scheduleLabel({ schedule: { days: [5, 4, 3, 2, 1], time: '09:00' } })).toBe('Weekdays 09:00');
    expect(scheduleLabel({ schedule: { days: [1], time: '08:30' } })).toBe('Mondays 08:30');
    expect(scheduleLabel({ schedule: null })).toBe('manual');
  });
});

describe('re-learning keeps column ids', () => {
  it('reuses ids for unchanged names and gives new columns unused ids', () => {
    const old = buildRecipe(cand, [{ field: 'f2', name: 'Post' }, { field: 'f5', name: 'Link' }], 'f5', 'u');
    const next = buildRecipe(cand, [{ field: 'f3', name: 'Image' }, { field: 'f5', name: 'link' }, { field: 'f2', name: 'Post' }], 'f5', 'u');
    const aligned = alignColumnIds(old, next);
    expect(aligned.fields.map((f) => [f.name, f.id])).toEqual([['Image', 'c3'], ['link', 'c2'], ['Post', 'c1']]);
    expect(aligned.keyField).toBe('c2');
    expect(Object.keys(aligned.golden.fill).sort()).toEqual(['c1', 'c2', 'c3']);
  });

  it('reads the model names by field id', () => {
    expect(labelNames({ list: 1, fields: [{ field: 'f1', name: 'Author', keep: false }] })).toEqual({ f1: 'Author' });
    expect(labelNames(null)).toEqual({});
  });
});

describe('the picker\'s "Spot repeats by"', () => {
  it('offers only fields that tell every item apart', () => {
    const c: Candidate = {
      ...cand,
      fields: [
        ...cand.fields,
        { id: 'f6', kind: 'number', path: 'span.likes', attr: 'text', fill: 1, unique: 1, samples: ['12'] },
        { id: 'f7', kind: 'text', path: 'span.author', attr: 'text', fill: 1, unique: 0.2, samples: ['Jane'] },
      ],
    };
    // Counts change between runs; a half-empty image or a repeated author can't identify a post.
    expect(keyOptions(c).map((f) => f.id)).toEqual(['f1', 'f2', 'f5']);
  });

  it('keeps the user\'s choice when it is one of them', () => {
    expect(pickKey(cand, 'f5')).toBe('f5');
    expect(buildRecipe(cand, [{ field: 'f2', name: 'Text' }], 'f5', 'https://s/').fields.find((f) => f.hidden)?.path).toBe('a.permalink');
  });
});

describe('Excel cells', () => {
  it('writes numbers as numbers, everything else as text', () => {
    expect(excelColumn('number', ['1,234', '987', '-12', '1.2K'])).toEqual([1234, 987, -12, '1.2K']);
    expect(excelColumn('number', ['-12.5'])).toEqual([-12.5]);
    expect(excelColumn('text', ['42', ''])).toEqual(['42', null]);
    expect(excelColumn('date', [undefined])).toEqual([null]);
  });

  it('reads decimals as the page writes them', () => {
    expect(excelColumn('number', ['96,40', '1.234,56', '1.280', '7'])).toEqual([96.4, 1234.56, 1280, 7]); // Italy, Germany, Spain
    expect(excelColumn('number', ['96.40', '1,234.56', '1,280', '7'])).toEqual([96.4, 1234.56, 1280, 7]); // UK, US
    expect(excelColumn('number', ['1 280,00', '1\u202f540,75', '87,20'])).toEqual([1280, 1540.75, 87.2]); // France
    expect(excelColumn('number', ['1.234.567', '12.034'])).toEqual([1234567, 12034]);
    expect(excelColumn('number', ['0,859', '1,859'])).toEqual([0.859, 1.859]);
  });

  it('leaves as text what it can\'t be sure of, and codes', () => {
    expect(excelColumn('number', ['1,859', '1,799'])).toEqual(['1,859', '1,799']);
    expect(excelColumn('number', ['96,40', '96.40', '12'])).toEqual(['96,40', '96.40', 12]); // two styles in one column
    expect(excelColumn('number', ['00123', '1234567890123456'])).toEqual(['00123', '1234567890123456']);
  });
});

describe('new rows', () => {
  const row = (runId: string, collectedAt: number) => ({ runId, collectedAt });

  it('are the latest run\'s rows', () => {
    expect(newRows([row('a', 1), row('a', 1), row('b', 5), row('b', 5)])).toEqual({ runId: 'b', count: 2, at: 5 });
  });

  it('are none when every row came from one run, or there are no rows', () => {
    expect(newRows([row('a', 1), row('a', 1)])).toEqual({ runId: null, count: 0, at: 1 });
    expect(newRows([])).toEqual({ runId: null, count: 0, at: null });
  });
});

describe('schedule picker', () => {
  it('recognises the presets and single days', () => {
    expect(dayChoice(EVERY_DAY)).toBe('every');
    expect(dayChoice([5, 4, 3, 2, 1])).toBe('weekdays');
    expect(dayChoice([3])).toBe('3');
    expect(dayChoice(undefined)).toBe('1');
    expect(dayChoice([1, 4])).toBe('custom');
  });

  it('turns a choice back into days, keeping a custom list as it was', () => {
    expect(daysFor('every', [])).toEqual(EVERY_DAY);
    expect(daysFor('weekdays', [])).toEqual(WEEKDAYS);
    expect(daysFor('0', [])).toEqual([0]);
    expect(daysFor('custom', [1, 4])).toEqual([1, 4]);
  });
});

describe('dates on screen', () => {
  it('shows a bare ISO date as that day, whatever the time zone', () => {
    expect(dateLabel('2026-11-05', false, 'en-GB')).toBe('5 Nov 2026');
    expect(dateLabel('2026-11-05', true, 'en-GB')).toBe('5 Nov');
  });
  it('adds the time when the value has one', () => {
    const label = dateLabel('2026-11-05T12:30:00Z', false, 'en-GB');
    expect(label).toMatch(/^5 Nov 2026, \d{2}:\d{2}$/);
  });
  it('leaves values that are not ISO dates alone', () => {
    expect(dateLabel('3d', false, 'en-GB')).toBe('3d');
    expect(dateLabel('Nov 5', false, 'en-GB')).toBe('Nov 5');
    expect(dateLabel('2026-13-45', false, 'en-GB')).toBe('2026-13-45');
  });
});
