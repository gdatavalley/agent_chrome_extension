// Every page starts here: apply the saved theme, font and language, load
// that language's dictionary, then render. PrefsProvider keeps the page in
// step when Settings (in this page or another) changes them.
import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { useLiveQuery } from 'dexie-react-hooks';
import './tokens.css';
import { db } from '../memory/db';
import { language, resolveLanguage, t, type Key, type Lang } from '../i18n/core';
import { setLanguage } from '../i18n/load';
import { applyPrefs, normalizePrefs, PREF_KEYS, readPrefs, resolveTheme, systemPrefersDark, type Prefs, type ThemeName } from './prefs';

interface PrefsState {
  prefs: Prefs;
  theme: ThemeName; // what the page shows now
  lang: Lang;
}

const PrefsContext = createContext<PrefsState | null>(null);

export function usePrefs(): PrefsState {
  const state = useContext(PrefsContext);
  if (!state) throw new Error('usePrefs outside PrefsProvider');
  return state;
}

function useLivePrefs(initial: Prefs): Prefs {
  const live = useLiveQuery(async () => {
    const rows = await db.settings.bulkGet(Object.values(PREF_KEYS));
    const [theme, darkStyle, font, lang] = rows.map((r) => r?.value);
    return normalizePrefs({ theme, darkStyle, font, language: lang });
  }, []);
  return live ?? initial;
}

function PrefsProvider({ initial, titleKey, children }: { initial: Prefs; titleKey?: Key; children: ReactNode }) {
  const prefs = useLivePrefs(initial);
  const [lang, setLang] = useState<Lang>(language());
  const [systemDark, setSystemDark] = useState(systemPrefersDark());

  useEffect(() => {
    const mq = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = () => setSystemDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    applyPrefs(prefs);
    const next = resolveLanguage(prefs.language);
    if (next !== language()) void setLanguage(next).then(() => setLang(next));
  }, [prefs, systemDark]);

  useEffect(() => {
    if (titleKey) document.title = t(titleKey);
  }, [titleKey, lang]);

  const theme = resolveTheme(prefs.theme, prefs.darkStyle, systemDark);
  // Remounting on a language change redraws every string at once; pages keep
  // their place through the URL hash and Dexie, not component state.
  return (
    <PrefsContext.Provider value={{ prefs, theme, lang }}>
      <React.Fragment key={lang}>{children}</React.Fragment>
    </PrefsContext.Provider>
  );
}

export async function mount(App: React.ComponentType, titleKey?: Key): Promise<void> {
  let initial = normalizePrefs({});
  try {
    initial = await readPrefs();
  } catch { /* database not ready: defaults, and the live query catches up */ }
  applyPrefs(initial);
  await setLanguage(resolveLanguage(initial.language));
  if (titleKey) document.title = t(titleKey);
  createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <PrefsProvider initial={initial} titleKey={titleKey}>
        <App />
      </PrefsProvider>
    </React.StrictMode>,
  );
}
