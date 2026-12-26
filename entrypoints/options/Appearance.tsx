// Settings › Language and appearance: language (detected from Chrome, can be
// overridden), theme, dark style and font. Each choice is saved at once and
// every open page follows (src/ui/mount.tsx).
import type { CSSProperties, ReactNode } from 'react';
import { detectLanguage, LANGS, LANGUAGE_NAMES, t, type Key, type Lang } from '../../src/i18n/core';
import { usePrefs } from '../../src/ui/mount';
import { savePref, type DarkStyle, type FontPref, type ThemePref } from '../../src/ui/prefs';

// Swatches drawn from the token values, so a card previews a theme the page
// isn't showing.
const SWATCH = {
  light: { paper: '#FFFFFF', wash: '#EEF4FC', ink: '#0B2A4A', accent: '#1F5FCC' },
  navy: { paper: '#0A1220', wash: '#121D30', ink: '#F3F7FD', accent: '#7AB0FF' },
  black: { paper: '#0A0A0A', wash: '#161616', ink: '#FFFFFF', accent: '#FFFFFF' },
} as const;

const FONT_CARDS: Array<{ id: FontPref; name: string; ui: string; mono: string; tag: Key }> = [
  { id: 'space', name: 'Space Grotesk', ui: '"Space Grotesk", system-ui, sans-serif', mono: '"Space Mono", ui-monospace, monospace', tag: 'prefs.fontDefault' },
  { id: 'bricolage', name: 'Bricolage Grotesque', ui: '"Bricolage Grotesque", system-ui, sans-serif', mono: '"Space Mono", ui-monospace, monospace', tag: 'prefs.fontCharacter' },
  { id: 'plex', name: 'IBM Plex Sans', ui: '"IBM Plex Sans", system-ui, sans-serif', mono: '"IBM Plex Mono", ui-monospace, monospace', tag: 'prefs.fontQuieter' },
  { id: 'atkinson', name: 'Atkinson Hyperlegible', ui: '"Atkinson Hyperlegible Next", system-ui, sans-serif', mono: '"Atkinson Hyperlegible Mono", ui-monospace, monospace', tag: 'prefs.fontReadable' },
];

const card = (on: boolean): CSSProperties => ({
  border: on ? '2px solid var(--accent)' : '1px solid var(--rule)',
  padding: on ? 9 : 10,
  borderRadius: 'var(--r-card)', background: 'var(--paper)', color: 'var(--ink)',
  font: 'inherit', textAlign: 'left', cursor: 'pointer',
});

function Pair({ left, right }: { left: keyof typeof SWATCH; right: keyof typeof SWATCH }) {
  const half = (s: (typeof SWATCH)[keyof typeof SWATCH], bg: string) => (
    <span style={{ flex: 1, background: bg, display: 'flex', flexDirection: 'column', gap: 5, padding: 8 }}>
      <span style={{ height: 5, width: '70%', borderRadius: 2, background: s.ink }} />
      <span style={{ height: 5, width: '45%', borderRadius: 2, background: s.accent }} />
    </span>
  );
  const l = SWATCH[left];
  const r = SWATCH[right];
  return (
    <span aria-hidden="true" style={{ display: 'flex', height: 54, borderRadius: 'var(--r-ctrl)', overflow: 'hidden', border: '1px solid var(--rule)' }}>
      {half(l, l.paper)}
      {half(r, left === right ? r.wash : r.paper)}
    </span>
  );
}

function Group({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 22 }}>
      <div style={{ fontWeight: 500 }}>{label}</div>
      {children}
      {note && <p className="prose" style={{ margin: 0, color: 'var(--ink-60)' }}>{note}</p>}
    </div>
  );
}

export function Appearance() {
  const { prefs } = usePrefs();
  const detected = detectLanguage();
  const chosen: Lang = prefs.language ?? detected;
  const dark = prefs.darkStyle;

  const themes: Array<{ id: ThemePref; label: Key; left: keyof typeof SWATCH; right: keyof typeof SWATCH }> = [
    { id: 'system', label: 'prefs.themeSystem', left: 'light', right: dark },
    { id: 'light', label: 'prefs.themeLight', left: 'light', right: 'light' },
    { id: 'dark', label: 'prefs.themeDark', left: dark, right: dark },
  ];
  const styles: Array<{ id: DarkStyle; label: Key }> = [
    { id: 'navy', label: 'prefs.darkNavy' },
    { id: 'black', label: 'prefs.darkBlack' },
  ];

  return (
    <div style={{ maxWidth: 720 }}>
      <h2 className="h3">{t('prefs.title')}</h2>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '6px 0 0' }}>{t('prefs.intro')}</p>

      <fieldset style={{ border: 0, margin: '22px 0 0', padding: 0 }}>
        <legend style={{ fontWeight: 500, padding: '0 0 8px' }}>{t('prefs.language')}</legend>
        {LANGS.map((code) => (
          <label key={code} className="setting-row" style={{ justifyContent: 'flex-start', cursor: 'pointer', padding: '10px 4px' }}>
            <input
              type="radio" name="language" checked={chosen === code}
              // Picking the detected language goes back to following Chrome.
              onChange={() => void savePref('language', code === detected ? null : code)}
            />
            <span lang={code === 'pt' ? 'pt-PT' : code} style={{ flex: 1 }}>{LANGUAGE_NAMES[code]}</span>
            {code === detected && (
              <span className="mono" style={{ fontSize: 11, background: 'var(--wash)', color: 'var(--ink-60)', borderRadius: 'var(--r-ctrl)', padding: '1px 6px' }}>
                {t('prefs.detected')}
              </span>
            )}
          </label>
        ))}
        <p className="prose" style={{ margin: 0, maxWidth: 'none', paddingTop: 10, borderTop: '1px solid var(--rule)', color: 'var(--ink-60)' }}>{t('prefs.languageNote')}</p>
      </fieldset>

      <Group label={t('prefs.theme')} note={t('prefs.themeNote')}>
        <div role="group" aria-label={t('prefs.theme')} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {themes.map((o) => (
            <button
              key={o.id} type="button" aria-pressed={prefs.theme === o.id}
              onClick={() => void savePref('theme', o.id)}
              style={{ ...card(prefs.theme === o.id), display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <Pair left={o.left} right={o.right} />
              <span style={{ fontWeight: prefs.theme === o.id ? 500 : 400 }}>{t(o.label)}</span>
            </button>
          ))}
        </div>
      </Group>

      <Group label={t('prefs.darkStyle')} note={t('prefs.darkNote')}>
        <div role="group" aria-label={t('prefs.darkStyle')} style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {styles.map((o) => {
            const s = SWATCH[o.id];
            return (
              <button
                key={o.id} type="button" aria-pressed={dark === o.id}
                onClick={() => void savePref('darkStyle', o.id)}
                style={{ ...card(dark === o.id), display: 'flex', alignItems: 'center', gap: 10 }}
              >
                <span aria-hidden="true" style={{ width: 54, height: 34, flex: 'none', borderRadius: 'var(--r-ctrl)', border: '1px solid var(--rule)', background: s.paper, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 4, padding: '0 7px' }}>
                  <span style={{ height: 4, width: '80%', borderRadius: 2, background: s.ink }} />
                  <span style={{ height: 4, width: '50%', borderRadius: 2, background: s.accent }} />
                </span>
                <span style={{ fontWeight: dark === o.id ? 500 : 400 }}>{t(o.label)}</span>
              </button>
            );
          })}
        </div>
      </Group>

      <Group label={t('prefs.font')} note={t('prefs.fontNote')}>
        <div role="group" aria-label={t('prefs.font')} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {FONT_CARDS.map((f) => (
            <button
              key={f.id} type="button" aria-pressed={prefs.font === f.id}
              onClick={() => void savePref('font', f.id)}
              style={{ ...card(prefs.font === f.id), padding: prefs.font === f.id ? '11px 13px' : '12px 14px', fontFamily: f.ui, display: 'flex', flexDirection: 'column', gap: 4 }}
            >
              <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontSize: 15, fontWeight: 500 }}>{f.name}</span>
                <span style={{ fontSize: 12, color: 'var(--ink-60)' }}>{t(f.tag)}</span>
              </span>
              <span>{t('prefs.fontSample')}</span>
              <span style={{ fontFamily: f.mono, fontSize: 11, color: 'var(--ink-60)', whiteSpace: 'pre' }}>01  10:42:03  12.4k</span>
            </button>
          ))}
        </div>
      </Group>

      <p className="prose" style={{ margin: '22px 0 0', maxWidth: 'none', paddingTop: 14, borderTop: '1px solid var(--rule)', color: 'var(--ink-60)' }}>{t('prefs.kept')}</p>
    </div>
  );
}
