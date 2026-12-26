// Appearance and language preferences (Settings › Language and appearance).
// Saved in Dexie like every other setting, and mirrored to localStorage so
// public/prefs-boot.js can apply them before the first paint — Dexie is async,
// localStorage isn't. Every extension page shares one origin, so the mirror
// is shared too.
import { getSetting, setSetting } from '../memory/db';
import { isLang, resolveLanguage, type Lang } from '../i18n/core';

export type ThemePref = 'system' | 'light' | 'dark';
export type DarkStyle = 'navy' | 'black';
export type FontPref = 'space' | 'bricolage' | 'plex' | 'atkinson';
export type ThemeName = 'light' | 'navy' | 'black';

export interface Prefs {
  theme: ThemePref;
  darkStyle: DarkStyle;
  font: FontPref;
  language: Lang | null; // null: follow Chrome
}

export const DEFAULT_PREFS: Prefs = { theme: 'system', darkStyle: 'navy', font: 'space', language: null };

export const PREF_KEYS = {
  theme: 'ui.theme',
  darkStyle: 'ui.darkStyle',
  font: 'ui.font',
  language: 'ui.language',
} as const;

export const FONTS: readonly FontPref[] = ['space', 'bricolage', 'plex', 'atkinson'];
export const MIRROR_KEY = 'ui.prefs';

const THEMES: readonly ThemePref[] = ['system', 'light', 'dark'];
const DARK_STYLES: readonly DarkStyle[] = ['navy', 'black'];

// Anything unexpected in storage falls back to the default, never throws.
export function normalizePrefs(raw: Partial<Record<keyof Prefs, unknown>>): Prefs {
  return {
    theme: THEMES.includes(raw.theme as ThemePref) ? (raw.theme as ThemePref) : DEFAULT_PREFS.theme,
    darkStyle: DARK_STYLES.includes(raw.darkStyle as DarkStyle) ? (raw.darkStyle as DarkStyle) : DEFAULT_PREFS.darkStyle,
    font: FONTS.includes(raw.font as FontPref) ? (raw.font as FontPref) : DEFAULT_PREFS.font,
    language: isLang(raw.language) ? raw.language : null,
  };
}

// The colour set a page uses. public/prefs-boot.js repeats this rule in
// plain JS; tests/prefs.test.ts keeps the two in step.
export function resolveTheme(theme: ThemePref, darkStyle: DarkStyle, systemDark: boolean): ThemeName {
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  return dark ? darkStyle : 'light';
}

export function systemPrefersDark(): boolean {
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export async function readPrefs(): Promise<Prefs> {
  const [theme, darkStyle, font, language] = await Promise.all([
    getSetting<unknown>(PREF_KEYS.theme, null),
    getSetting<unknown>(PREF_KEYS.darkStyle, null),
    getSetting<unknown>(PREF_KEYS.font, null),
    getSetting<unknown>(PREF_KEYS.language, null),
  ]);
  return normalizePrefs({ theme, darkStyle, font, language });
}

export async function savePref<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<void> {
  await setSetting(PREF_KEYS[key], value);
}

// Sets the attributes tokens.css reads, and refreshes the mirror.
export function applyPrefs(prefs: Prefs, doc: Document = document): ThemeName {
  const theme = resolveTheme(prefs.theme, prefs.darkStyle, systemPrefersDark());
  const lang = resolveLanguage(prefs.language);
  const root = doc.documentElement;
  root.setAttribute('data-theme', theme);
  root.setAttribute('data-font', prefs.font);
  root.lang = lang === 'pt' ? 'pt-PT' : lang;
  try {
    localStorage.setItem(MIRROR_KEY, JSON.stringify({ ...prefs, lang }));
  } catch { /* storage full or blocked: the next load just follows Chrome */ }
  return theme;
}
