// The sun/moon button in the Tasks header: flips between light and dark in
// one click, using the dark style chosen in Settings. It saves an explicit
// choice, so "Match Chrome" stays one click away in Settings.
import { t } from '../i18n/core';
import { usePrefs } from './mount';
import { savePref } from './prefs';

export function ThemeToggle() {
  const { theme } = usePrefs();
  const dark = theme !== 'light';
  const label = dark ? t('theme.toLight') : t('theme.toDark');
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => void savePref('theme', dark ? 'light' : 'dark')}
      style={{
        background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'var(--ink-60)',
        display: 'inline-flex', alignItems: 'center', lineHeight: 1,
      }}
    >
      {dark ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.6A8 8 0 0 1 9.4 4a8 8 0 1 0 10.6 10.6Z" />
        </svg>
      )}
    </button>
  );
}
