// Every dictionary, statically — for the service worker, which can't use
// import() (MV3), and for tests.
import { en } from './en';
import { it } from './it';
import { fr } from './fr';
import { es } from './es';
import { de } from './de';
import { pt } from './pt';
import type { Dict, Lang } from './core';

export const DICTIONARIES: Record<Lang, Dict> = { en, it, fr, es, de, pt };
