// @vitest-environment happy-dom
// Appearance preferences: storage values are normalised, the theme rule is
// right, and public/prefs-boot.js (plain JS that runs before the bundle)
// reaches the same theme as resolveTheme() for every combination.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import BOOT from '../public/prefs-boot.js?raw';
import {
  DEFAULT_PREFS, MIRROR_KEY, applyPrefs, normalizePrefs, resolveTheme,
  type DarkStyle, type FontPref, type ThemePref,
} from '../src/ui/prefs';

function setSystemDark(dark: boolean): void {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: dark && q.includes('dark'), media: q }));
}

function runBoot(): void {
  new Function(BOOT)();
}

beforeEach(() => {
  localStorage.clear();
  const root = document.documentElement;
  for (const a of ['data-theme', 'data-font', 'lang']) root.removeAttribute(a);
  vi.unstubAllGlobals();
});

describe('normalizePrefs', () => {
  it('keeps valid values', () => {
    expect(normalizePrefs({ theme: 'dark', darkStyle: 'black', font: 'plex', language: 'it' }))
      .toEqual({ theme: 'dark', darkStyle: 'black', font: 'plex', language: 'it' });
  });

  it('falls back to the defaults for anything unexpected', () => {
    expect(normalizePrefs({ theme: 'sepia', darkStyle: 3, font: null, language: 'pt-BR' })).toEqual(DEFAULT_PREFS);
    expect(normalizePrefs({})).toEqual(DEFAULT_PREFS);
  });

  it('defaults to Match Chrome, Navy, Space Grotesk and the detected language', () => {
    expect(DEFAULT_PREFS).toEqual({ theme: 'system', darkStyle: 'navy', font: 'space', language: null });
  });
});

describe('resolveTheme', () => {
  it('light is light whatever Chrome says', () => {
    expect(resolveTheme('light', 'black', true)).toBe('light');
  });
  it('dark uses the chosen dark style', () => {
    expect(resolveTheme('dark', 'navy', false)).toBe('navy');
    expect(resolveTheme('dark', 'black', false)).toBe('black');
  });
  it('Match Chrome follows the system', () => {
    expect(resolveTheme('system', 'navy', false)).toBe('light');
    expect(resolveTheme('system', 'black', true)).toBe('black');
  });
});

describe('prefs-boot.js agrees with resolveTheme', () => {
  const themes: ThemePref[] = ['system', 'light', 'dark'];
  const styles: DarkStyle[] = ['navy', 'black'];
  for (const theme of themes) for (const darkStyle of styles) for (const systemDark of [false, true]) {
    it(`${theme} / ${darkStyle} / system ${systemDark ? 'dark' : 'light'}`, () => {
      setSystemDark(systemDark);
      localStorage.setItem(MIRROR_KEY, JSON.stringify({ theme, darkStyle, font: 'atkinson', lang: 'pt' }));
      runBoot();
      const root = document.documentElement;
      expect(root.getAttribute('data-theme')).toBe(resolveTheme(theme, darkStyle, systemDark));
      expect(root.getAttribute('data-font')).toBe('atkinson');
      expect(root.lang).toBe('pt-PT');
    });
  }

  it('does nothing without a mirror, so CSS follows Chrome', () => {
    runBoot();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('survives a broken mirror', () => {
    localStorage.setItem(MIRROR_KEY, '{not json');
    expect(runBoot).not.toThrow();
  });
});

describe('applyPrefs', () => {
  it('sets the attributes and writes the mirror prefs-boot.js reads', () => {
    setSystemDark(true);
    const font: FontPref = 'bricolage';
    const theme = applyPrefs({ theme: 'system', darkStyle: 'black', font, language: 'de' });
    const root = document.documentElement;
    expect(theme).toBe('black');
    expect(root.getAttribute('data-theme')).toBe('black');
    expect(root.getAttribute('data-font')).toBe('bricolage');
    expect(root.lang).toBe('de');
    expect(JSON.parse(localStorage.getItem(MIRROR_KEY)!)).toMatchObject({ theme: 'system', darkStyle: 'black', font, lang: 'de' });
  });

  it('round-trips through prefs-boot.js on the next load', () => {
    setSystemDark(false);
    applyPrefs({ theme: 'dark', darkStyle: 'navy', font: 'plex', language: 'it' });
    for (const a of ['data-theme', 'data-font', 'lang']) document.documentElement.removeAttribute(a);
    runBoot();
    expect(document.documentElement.getAttribute('data-theme')).toBe('navy');
    expect(document.documentElement.lang).toBe('it');
  });
});
