// The texts for the Chrome Web Store (docs/store/): within the dashboard's
// limits, in step with the build, and never naming the company behind our
// credits (PROJECT.md, rule 13).
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PROVIDER_IDS, PROVIDERS } from '../src/llm/providers';
import { DEFAULT_OFFERS as OFFERS } from '../src/shared/offers';

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const listing = read('docs/store/listing.md');
const LANGUAGES = { English: 'en', Italian: 'it', French: 'fr', Spanish: 'es', German: 'de', Portuguese: 'pt_PT' };

const sections = listing.split('\n## ').slice(1).map((s) => ({
  folder: LANGUAGES[s.split(/[ ,\n]/)[0] as keyof typeof LANGUAGES],
  summary: /^Summary: (.+)$/m.exec(s)?.[1] ?? '',
  text: /```text\n([\s\S]*?)\n```/.exec(s)?.[1] ?? '',
}));

describe('store listing', () => {
  it('has the six languages', () => {
    expect(sections.map((s) => s.folder)).toEqual(Object.values(LANGUAGES));
  });

  it.each(sections)('$folder: summary matches the package and fits', ({ folder, summary }) => {
    const { extDescription, extName } = JSON.parse(read(`public/_locales/${folder}/messages.json`));
    expect(summary).toBe(extDescription.message);
    expect(summary.length).toBeLessThanOrEqual(132);
    expect(extName.message.length).toBeLessThanOrEqual(45);
  });

  it.each(sections)('$folder: names no provider, gives the prices and the seller', ({ text }) => {
    for (const id of PROVIDER_IDS) if (id !== 'google') expect(text).not.toContain(PROVIDERS[id].name.split(' ')[0]);
    expect(text).not.toMatch(/gpt|gemini|claude/i);
    // 6.99 and 15.99, or 6,99 and 15,99.
    for (const eur of [OFFERS.credits.eur, OFFERS.licence.eur]) expect(text).toMatch(new RegExp(String(eur).replace('.', '[.,]')));
    expect(text.replace(/[.,\s ]/g, '')).toContain(String(OFFERS.credits.credits));
    expect(text).toContain('Paddle');
    expect(text).toContain('Google');
    expect(text).not.toMatch(/!|\bplease\b|per favore|s’il vous plaît|por favor|\bbitte\b/i);
    // The same structure in every language: nothing left out of one.
    expect(text.split('\n').length).toBe(sections[0]!.text.split('\n').length);
  });

  it.each(sections)('$folder: has its five screenshots', ({ folder }) => {
    for (const name of ['1-automations', '2-every-step', '3-your-approval', '4-collected-data', '5-limits']) {
      expect(existsSync(fileURLToPath(new URL(`../docs/store/screenshots/${folder}/${name}.png`, import.meta.url)))).toBe(true);
    }
  });
});

describe('permission reasons', () => {
  const reasons = read('docs/store/permission-justifications.md');
  const blocks = [...reasons.matchAll(/\n## ([^\n]+)\n[\s\S]*?```text\n([\s\S]*?)\n```/g)].map((m) => ({ name: m[1]!, text: m[2]! }));

  it('covers exactly the permissions the release check expects', () => {
    const expected = /EXPECTED_PERMISSIONS = \[([\s\S]*?)\]/.exec(read('scripts/release-check.mjs'))![1]!.match(/'([^']+)'/g)!.map((p) => p.slice(1, -1));
    const covered = blocks.map((b) => b.name).filter((n) => /^[a-zA-Z]+$/.test(n));
    expect(covered.sort()).toEqual(expected.sort());
  });

  it.each(blocks)('$name: fits the 1,000 characters of its field', ({ text }) => {
    expect(text.length).toBeLessThanOrEqual(1000);
  });
});
