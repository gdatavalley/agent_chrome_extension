// Writes one review spreadsheet per language for the people checking the
// translations: docs/i18n/review/review-<lang>.xlsx, with the key, where the
// text appears (the comment above it in src/i18n/en/*.ts), the English, the
// translation, and empty "Suggested change" and "Comment" columns.
//
//   npm run i18n:sheet            all five languages
//   npm run i18n:sheet -- it de   only these
//
// The sheets are generated, so they're gitignored: run this again after any
// wording change. docs/i18n/glossary.md is the reviewers' brief.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import writeExcelFile from 'write-excel-file/node';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);
const { DICTIONARIES } = await jiti.import(join(root, 'src/i18n/all.ts'));
const { LANGUAGE_NAMES } = await jiti.import(join(root, 'src/i18n/core.ts'));

const AREAS = {
  common: 'Shared (log, outcomes, notifications, dates)',
  panel: 'Side panel',
  ui: 'Side panel and history: step log, column picker',
  tasks: 'General and automations tab',
  data: 'Collected data',
  options: 'Settings',
  onboarding: 'Welcome screens',
};

// Key → "Area › comment above it", read from the English source files.
function contexts() {
  const out = new Map();
  const dir = join(root, 'src/i18n/en');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
    const area = AREAS[file.replace(/\.ts$/, '')] ?? file;
    let block = [];
    let comment = '';
    for (const line of readFileSync(join(dir, file), 'utf8').split(/\r?\n/)) {
      const c = line.match(/^\s*\/\/\s?(.*)$/);
      if (c) {
        block.push(c[1].trim());
        continue;
      }
      if (block.length) {
        comment = block.join(' ');
        block = [];
      }
      if (!line.trim()) continue;
      const k = line.match(/^\s*['"]([\w.]+)['"]\s*:/);
      if (!k) continue;
      const inline = line.match(/\/\/\s?(.*)$/)?.[1]?.trim();
      out.set(k[1], [area, comment, inline].filter(Boolean).join(' › '));
    }
  }
  return out;
}

const wanted = process.argv.slice(2);
const langs = Object.keys(DICTIONARIES).filter((l) => l !== 'en' && (!wanted.length || wanted.includes(l)));
const en = DICTIONARIES.en;
const where = contexts();
const outDir = join(root, 'docs/i18n/review');
mkdirSync(outDir, { recursive: true });

const head = (value) => ({ value, fontWeight: 'bold', backgroundColor: '#EEF4FC' });
const text = (value, extra = {}) => ({ value, wrap: true, alignVertical: 'top', ...extra });

for (const lang of langs) {
  const dict = DICTIONARIES[lang];
  const rows = [
    [head('Key'), head('Where it appears'), head('English'), head(LANGUAGE_NAMES[lang]), head('Suggested change'), head('Comment')],
  ];
  let same = 0;
  for (const key of Object.keys(en)) {
    // Identical to the English: often fine (a brand name, "OK"), sometimes
    // a text nobody translated. Highlighted so the reviewer looks twice.
    const identical = dict[key] === en[key] && /\p{L}{3}/u.test(en[key]);
    if (identical) same++;
    rows.push([
      text(key, { color: '#48627F' }),
      text(where.get(key) ?? ''),
      text(en[key]),
      text(dict[key], identical ? { backgroundColor: '#FFF4CC' } : {}),
      text(''),
      text(''),
    ]);
  }
  const file = join(outDir, `review-${lang}.xlsx`);
  await writeExcelFile(rows, {
    columns: [{ width: 28 }, { width: 36 }, { width: 48 }, { width: 48 }, { width: 36 }, { width: 30 }],
    stickyRowsCount: 1,
  }).toFile(file);
  console.log(`${file}  ${rows.length - 1} texts, ${same} identical to English`);
}
