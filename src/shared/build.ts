// What differs between a development build (npm run dev, the E2E harness) and
// a production build (npm run build / npm run zip). Vite replaces
// import.meta.env.* at build time, so a branch on import.meta.env.DEV is
// dropped from production bundles. Test the flag where it is used rather than
// through a re-exported constant, so the bundler can always see it.
import type { BillingTier } from './types';

/**
 * The billing mode before the user picks one. Production has no mock: a fresh
 * install uses credits (and asks the user to sign in) until they add a key.
 */
export const DEFAULT_LLM_MODE: BillingTier = import.meta.env.DEV ? 'mock' : 'hosted';

/**
 * The credits and sign-in server. Production builds take it from WXT_WORKER_URL
 * at build time; `npm run zip` refuses to package a build without one.
 */
export const DEFAULT_WORKER_URL: string =
  (import.meta.env.WXT_WORKER_URL as string | undefined)
  || (import.meta.env.DEV ? 'http://localhost:8787' : '');

/**
 * The public website (privacy policy, terms, refunds, support), from
 * WXT_SITE_URL at build time. Empty until it is online: links to it then don't
 * show (src/ui/SiteLinks.tsx), and `npm run zip` refuses to package the build.
 */
export const SITE_URL: string = ((import.meta.env.WXT_SITE_URL as string | undefined) ?? '').replace(/\/+$/, '');

/** The mode to run with. A stored 'mock' (left from a dev install) can't run in production. */
export function effectiveMode(stored: string | null | undefined): BillingTier {
  if (stored === 'byok' || stored === 'hosted') return stored;
  if (stored === 'mock' && import.meta.env.DEV) return 'mock';
  return DEFAULT_LLM_MODE;
}
