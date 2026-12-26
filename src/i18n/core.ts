// Runtime translation (PROJECT.md departures: own dictionaries, not
// chrome.i18n, because chrome.i18n can't switch language inside the
// extension). en.ts is the source; every other language must have every key
// (it.ts etc. `satisfies Dict`, so a missing key fails the type-check).
//
// Pure apart from the module-level current dictionary. Pages load one
// language lazily (load.ts); the service worker registers all of them
// statically (all.ts), because a service worker can't use import().
import { en } from './en';

export type Lang = 'en' | 'it' | 'fr' | 'es' | 'de' | 'pt';
export const LANGS: readonly Lang[] = ['en', 'it', 'fr', 'es', 'de', 'pt'];

export type Key = keyof typeof en;
export type Dict = { readonly [K in Key]: string };
// A param may itself be a Msg (e.g. "The page changed. {reason}"), rendered
// in the same language.
export type Params = { [name: string]: string | number | Msg };

// A sentence written by code (the step log, outcomes, notifications) stored
// as a key, so it shows in the language of whoever reads it later. The
// English text is stored next to it for the model's history and old readers.
// With count, key is a plural base and the form is picked when the message
// is shown, by the reader's language (French counts 0 as singular, English
// doesn't); {n} is the count, formatted for that language.
export interface Msg {
  key: Key | PluralBase;
  params?: Params;
  count?: number;
}

// Plural keys come in pairs: `<base>_one` and `<base>_other`.
export type PluralBase = { [K in Key]: K extends `${infer B}_one` ? B : never }[Key];

// Each language in itself, for the language list.
export const LANGUAGE_NAMES: Record<Lang, string> = {
  en: 'English',
  it: 'Italiano',
  fr: 'Français',
  es: 'Español',
  de: 'Deutsch',
  pt: 'Português (Portugal)',
};

// In English, for the model's instructions.
export const LANGUAGE_IN_ENGLISH: Record<Lang, string> = {
  en: 'English',
  it: 'Italian',
  fr: 'French',
  es: 'Spanish',
  de: 'German',
  pt: 'European Portuguese',
};

// Intl locale per language. English uses en-GB: day before month and a
// 24-hour clock, which is the product's existing date voice ("19 Dec 14:02").
const LOCALES: Record<Lang, string> = {
  en: 'en-GB', it: 'it-IT', fr: 'fr-FR', es: 'es-ES', de: 'de-DE', pt: 'pt-PT',
};

let currentLang: Lang = 'en';
let currentDict: Dict = en;

export function useDictionary(lang: Lang, dict: Dict): void {
  currentLang = lang;
  currentDict = dict;
}

export function language(): Lang {
  return currentLang;
}

export function locale(lang: Lang = currentLang): string {
  return LOCALES[lang];
}

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

// Chrome's UI language ("it", "pt-BR", "de-AT") → one of ours. Any
// Portuguese gets European Portuguese; anything else English.
export function detectLanguage(tag?: string): Lang {
  const raw = tag ?? uiLanguage();
  const primary = raw.toLowerCase().split(/[-_]/)[0] ?? '';
  return isLang(primary) ? primary : 'en';
}

function uiLanguage(): string {
  try {
    const fromChrome = globalThis.chrome?.i18n?.getUILanguage?.();
    if (fromChrome) return fromChrome;
  } catch { /* not in an extension context */ }
  return globalThis.navigator?.language ?? 'en';
}

// The saved choice wins; with none, follow Chrome.
export function resolveLanguage(saved: unknown): Lang {
  return isLang(saved) ? saved : detectLanguage();
}

export function fill(text: string, params?: Params, dict: Dict = currentDict, lang: Lang = currentLang): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    if (!(name in params)) return whole;
    const value = params[name]!;
    return typeof value === 'object' ? renderMsg(value, dict, lang) : String(value);
  });
}

export function translate(dict: Dict, key: Key, params?: Params, lang: Lang = currentLang): string {
  return fill(dict[key] ?? en[key] ?? key, params, dict, lang);
}

export function msg(key: Key, params?: Params): Msg {
  return params ? { key, params } : { key };
}

export function plural(base: PluralBase, count: number, params?: Params): Msg {
  return params ? { key: base, count, params } : { key: base, count };
}

function renderMsg(m: Msg, dict: Dict, lang: Lang): string {
  if (m.count != null) {
    const key = pluralKey(m.key as PluralBase, m.count, lang);
    return translate(dict, key, { n: formatNumber(m.count, lang), ...m.params }, lang);
  }
  return isKey(m.key) ? translate(dict, m.key, m.params, lang) : String(m.key);
}

export function t(key: Key, params?: Params): string {
  return translate(currentDict, key, params);
}

export function pluralKey(base: PluralBase, n: number, lang: Lang = currentLang): Key {
  const form = new Intl.PluralRules(LOCALES[lang]).select(n);
  return (form === 'one' ? `${base}_one` : `${base}_other`) as Key;
}

// tn('steps', 3) → "3 steps"; {n} is formatted for the locale.
export function tn(base: PluralBase, n: number, params?: Params): string {
  return t(pluralKey(base, n), { n: formatNumber(n), ...params });
}

export function tm(m: Msg | undefined, fallback = ''): string {
  if (!m) return fallback;
  if (m.count == null && !isKey(m.key)) return fallback; // a key this version doesn't know
  return renderMsg(m, currentDict, currentLang);
}

export function isKey(value: unknown): value is Key {
  return typeof value === 'string' && value in en;
}

// English rendering, for text stored next to a Msg.
export function inEnglish(m: Msg): string {
  return renderMsg(m, en, 'en');
}

// The same message in a given language (the service worker's notifications).
export function inLanguage(m: Msg, dict: Dict, lang: Lang): string {
  return renderMsg(m, dict, lang);
}

export function formatNumber(n: number, lang: Lang = currentLang): string {
  return n.toLocaleString(LOCALES[lang]);
}
