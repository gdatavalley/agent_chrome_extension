// What the service worker needs to write notifications in the user's
// language: the shared area only (notify.*, plus the log and error texts a
// notification can quote, all in common). The full dictionaries would add
// ~300 KB to the service worker, which Chrome parses again on every wake.
// Anything missing falls back to English (translate()).
import { en } from './en';
import { common as it } from './it/common';
import { common as fr } from './fr/common';
import { common as es } from './es/common';
import { common as de } from './de/common';
import { common as pt } from './pt/common';
import type { Dict, Lang } from './core';

export const NOTIFY_DICTIONARIES: Record<Lang, Dict> = {
  en,
  it: { ...en, ...it },
  fr: { ...en, ...fr },
  es: { ...en, ...es },
  de: { ...en, ...de },
  pt: { ...en, ...pt },
};
