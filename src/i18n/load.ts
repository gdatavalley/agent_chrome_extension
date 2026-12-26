// Pages load only the language in use; English is always bundled.
import { en } from './en';
import { useDictionary, type Dict, type Lang } from './core';

const loaders: Record<Exclude<Lang, 'en'>, () => Promise<Dict>> = {
  it: () => import('./it').then((m) => m.it),
  fr: () => import('./fr').then((m) => m.fr),
  es: () => import('./es').then((m) => m.es),
  de: () => import('./de').then((m) => m.de),
  pt: () => import('./pt').then((m) => m.pt),
};

export async function setLanguage(lang: Lang): Promise<void> {
  if (lang === 'en') {
    useDictionary('en', en);
    return;
  }
  try {
    useDictionary(lang, await loaders[lang]());
  } catch {
    useDictionary('en', en); // a missing chunk must never leave the page blank
  }
}
