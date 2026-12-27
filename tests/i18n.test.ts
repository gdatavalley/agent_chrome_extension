// The dictionaries and the helpers that read them. The completeness checks
// run over every language, so a translation that drops a key, a {placeholder}
// or a <tag> fails here before anyone sees a raw key on screen.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { DICTIONARIES } from '../src/i18n/all';
import { en } from '../src/i18n/en';
import {
  LANGS, detectLanguage, fill, formatNumber, inEnglish, inLanguage, isKey, locale, msg, plural,
  pluralKey, resolveLanguage, t, tm, tn, useDictionary, type Dict, type Key, type Lang,
} from '../src/i18n/core';
import { missedReasonText, noteText, targetText, verbText } from '../src/i18n/log';
import { csvCell, csvDelimiter, toCsv } from '../src/collect/export';

const KEYS = Object.keys(en) as Key[];
const fromRoot = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tags = (s: string) => [...s.matchAll(/<\/?(\w+)>/g)].map((m) => m[0]).sort();

afterEach(() => useDictionary('en', en));

describe('every language', () => {
  for (const lang of LANGS) {
    const dict = DICTIONARIES[lang] as Record<string, string>;

    it(`${lang} has every key and nothing extra`, () => {
      expect(Object.keys(dict).sort()).toEqual([...KEYS].sort());
    });

    it(`${lang} keeps every {placeholder} and <tag>`, () => {
      const wrong = KEYS.filter((k) => {
        const text = dict[k] ?? '';
        return placeholders(text).join() !== placeholders(en[k]).join() || tags(text).join() !== tags(en[k]).join();
      });
      expect(wrong).toEqual([]);
    });

    it(`${lang} has no empty text`, () => {
      expect(KEYS.filter((k) => !dict[k]?.trim())).toEqual([]);
    });

    if (lang !== 'en') {
      // Some texts are rightly the same (brand names, "CSV", Spanish
      // "General"); a whole area left in English is not.
      it(`${lang} is actually translated`, () => {
        const words = KEYS.filter((k) => /\p{L}{4}/u.test(en[k]));
        const same = words.filter((k) => dict[k] === en[k]);
        expect(same.length / words.length).toBeLessThan(0.15);
      });
    }

    it(`${lang} follows the copy rules: no exclamation marks, no "please"`, () => {
      const please = /\b(please|per favore|s'il vous plaît|s’il vous plaît|por favor|bitte)\b/i;
      const bad = KEYS.filter((k) => /\p{L}!/u.test(dict[k] ?? '') || /¡/.test(dict[k] ?? '') || please.test(dict[k] ?? ''));
      expect(bad).toEqual([]);
    });
  }

  it('plural keys come in _one/_other pairs', () => {
    const ones = KEYS.filter((k) => k.endsWith('_one'));
    const others = KEYS.filter((k) => k.endsWith('_other'));
    expect(ones.map((k) => k.slice(0, -4)).sort()).toEqual(others.map((k) => k.slice(0, -6)).sort());
  });
});

// Readable text never names the company behind our credits (PROJECT.md rule
// 13). The own-key screens do name providers, because there the user picks one
// and pastes its key. Anywhere else, say "our providers" or use {provider}.
describe('provider names only where the user picks a provider', () => {
  const PROVIDER = /\b(openai|anthropic|claude|gemini|openrouter|opencode)\b/i;
  const MODEL_ID = /\b(gpt|claude|gemini)-/i;
  // keys.*: shown only beside a key field (KeyTip, BillingCheck).
  const OWN_KEY = ['options.keys.', 'options.models.', 'onboarding.key.', 'keys.'];
  const ownKey = (k: string) => OWN_KEY.some((area) => k.startsWith(area));

  for (const lang of LANGS) {
    const dict = DICTIONARIES[lang] as Record<string, string>;

    it(`${lang} names a provider only on the own-key screens`, () => {
      expect(KEYS.filter((k) => !ownKey(k) && (PROVIDER.test(dict[k]!) || MODEL_ID.test(dict[k]!)))).toEqual([]);
    });

    it(`${lang} has no gpt- model id in any text`, () => {
      expect(KEYS.filter((k) => /\bgpt-/i.test(dict[k]!))).toEqual([]);
    });
  }

  it('the store texts and our sign-in and payment pages name no provider', () => {
    const files = [
      ...readdirSync(fromRoot('public/_locales')).map((lang) => `public/_locales/${lang}/messages.json`),
      ...readdirSync(fromRoot('backend/hosting')).map((name) => `backend/hosting/${name}`),
    ];
    expect(files.length).toBeGreaterThan(6);
    const named = files.filter((f) => {
      const text = readFileSync(fromRoot(f), 'utf8');
      return PROVIDER.test(text) || MODEL_ID.test(text);
    });
    expect(named).toEqual([]);
  });
});

// Every text is for the person using the product: no notes about what is or
// isn't built yet, and no words from the code. Texts that only dev builds
// show (the mock provider) are exempt.
describe('texts are written for users', () => {
  const MARKERS = /\b(TODO|FIXME|TBD)\b/; // case-sensitive: Spanish "todo" is a word
  const CODE_WORDS = /wired up|eingebunden|Web Crypto|\bLLM\b|one-token|re-observ|escalation|off-origin|never-touch|confirm gate/i;

  it.each(LANGS)('%s has no developer notes or code words', (lang) => {
    const dict = DICTIONARIES[lang] as Record<string, string>;
    const bad = KEYS.filter((k) => !/mock/i.test(k) && (MARKERS.test(dict[k]!) || CODE_WORDS.test(dict[k]!)));
    expect(bad).toEqual([]);
  });
});

describe('t and tn', () => {
  it('fills placeholders and leaves unknown ones alone', () => {
    expect(fill('{a} and {b}', { a: 1 })).toBe('1 and {b}');
  });

  it('renders a Msg inside a placeholder in the same language', () => {
    expect(fill(en['attention.pageChanged'], { reason: msg('log.scheme', { scheme: 'file' }) }))
      .toBe('The page changed. file: addresses are never opened');
  });

  it('picks the plural form by language', () => {
    expect(tn('count.steps', 1)).toBe('1 step');
    expect(tn('count.steps', 0)).toBe('0 steps');
    // French counts 0 as singular; European Portuguese doesn't.
    expect(pluralKey('count.steps', 0, 'fr')).toBe('count.steps_one');
    expect(pluralKey('count.steps', 0, 'pt')).toBe('count.steps_other');
    expect(pluralKey('count.steps', 1, 'de')).toBe('count.steps_one');
  });

  it('formats {n} for the language', () => {
    expect(tn('count.rows', 12345)).toBe('12,345 rows');
    expect(formatNumber(12345, 'de')).toBe('12.345');
    expect(formatNumber(12345, 'it')).toBe('12.345');
    expect(formatNumber(12345, 'fr').replace(/\s/g, ' ')).toBe('12 345');
  });

  it('falls back to English for a missing text', () => {
    useDictionary('it', { ...en, 'count.tokens': undefined } as unknown as Dict);
    expect(t('count.tokens', { n: 3 })).toBe('3 tokens');
  });
});

describe('stored messages', () => {
  const fr: Dict = { ...en, 'count.steps_one': '{n} étape', 'count.steps_other': '{n} étapes' };

  it('renders in the reader’s language, with the reader’s plural rule', () => {
    const m = plural('count.steps', 0);
    expect(inEnglish(m)).toBe('0 steps');
    expect(inLanguage(m, fr, 'fr')).toBe('0 étape');
  });

  it('shows the stored English when this version doesn’t know the key', () => {
    expect(tm({ key: 'log.fromTheFuture' as Key }, 'Old text')).toBe('Old text');
    expect(tm(undefined, 'Old text')).toBe('Old text');
    expect(isKey('log.fromTheFuture')).toBe(false);
  });

  it('shows log verbs through the dictionary, unknown ones as stored', () => {
    useDictionary('fr', { ...en, 'verb.clicked': 'Cliqué' });
    expect(verbText({ verb: 'Clicked' })).toBe('Cliqué');
    expect(verbText({ verb: 'Something new' })).toBe('Something new');
    expect(verbText({ verb: 'Found 3 things', verbMsg: plural('log.found', 3) })).toBe('Found 3 things to interact with');
  });

  it('translates code-written targets but not page text', () => {
    expect(targetText({ target: 'down' })).toBe(en['log.down']);
    expect(targetText({ target: '⟨button #12⟩ "Save"' })).toBe('⟨button #12⟩ "Save"');
  });

  it('prefers the Msg over the stored note', () => {
    expect(noteText({ note: 'english', noteMsg: msg('log.scheme', { scheme: 'data' }) })).toBe('data: addresses are never opened');
    expect(noteText({ note: 'only english' })).toBe('only english');
  });

  it('translates the scheduler’s missed-run reasons', () => {
    expect(missedReasonText({ summary: 'english', meta: { reason: msg('missed.chromeClosed') } })).toBe(en['missed.chromeClosed']);
    expect(missedReasonText({ summary: 'only english' })).toBe('only english');
  });
});

describe('language detection', () => {
  const cases: [string, Lang][] = [
    ['it', 'it'], ['it-IT', 'it'], ['fr-CA', 'fr'], ['es-419', 'es'], ['de_AT', 'de'],
    ['pt-BR', 'pt'], ['pt-PT', 'pt'], ['en-US', 'en'], ['nl', 'en'], ['', 'en'],
  ];
  for (const [tag, lang] of cases) {
    it(`${tag || '(empty)'} → ${lang}`, () => expect(detectLanguage(tag)).toBe(lang));
  }

  it('a saved choice wins; anything else follows the browser', () => {
    expect(resolveLanguage('de')).toBe('de');
    expect(resolveLanguage(null)).toBe(detectLanguage());
    expect(resolveLanguage('xx')).toBe(detectLanguage());
  });

  it('maps languages to Intl locales', () => {
    expect(LANGS.map((l) => locale(l))).toEqual(['en-GB', 'it-IT', 'fr-FR', 'es-ES', 'de-DE', 'pt-PT']);
  });
});

describe('CSV for each language', () => {
  it('uses a semicolon where Excel expects one', () => {
    expect(csvDelimiter('en')).toBe(',');
    for (const lang of ['it', 'fr', 'es', 'de', 'pt'] as const) expect(csvDelimiter(lang)).toBe(';');
  });

  it('quotes cells that contain the delimiter in use', () => {
    expect(csvCell('a;b', ';')).toBe('"a;b"');
    expect(csvCell('a;b', ',')).toBe('a;b');
    expect(csvCell('a,b', ';')).toBe('a,b');
  });

  it('joins a row with the delimiter', () => {
    const csv = toCsv([{ id: 'a', name: 'Name' }, { id: 'b', name: 'Price' }] as never, [{ values: { a: 'X', b: '1,50' } }] as never, ';');
    expect(csv.split(/\r?\n/)[0]).toMatch(/Name;Price$/);
    expect(csv).toContain('X;1,50');
  });
});

describe('notifications in the service worker', () => {
  it('render every notify key in every language from the shared area alone', async () => {
    const { NOTIFY_DICTIONARIES } = await import('../src/i18n/notify');
    for (const lang of LANGS) {
      for (const k of KEYS.filter((key) => key.startsWith('notify.') || key.startsWith('error.'))) {
        expect(NOTIFY_DICTIONARIES[lang][k]).toBe(DICTIONARIES[lang][k]);
      }
    }
  });
});
