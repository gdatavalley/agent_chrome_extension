// The account on our server (spec §8.1b): signing in, what the account holds,
// whether a run may start, and buying. The access token lasts 15 minutes and
// is refreshed as needed; an expired session parks runs as paused:auth
// (§3.5), never discards a checkpoint.
import { getSetting, setSetting } from '../memory/db';
import { DEFAULT_WORKER_URL } from '../shared/build';
import { UserError } from '../shared/messages';
import { parseOffers, RUN_START_CREDITS, type Offers, type Product } from '../shared/offers';
import type { BillingTier } from '../shared/types';
import { msg } from '../i18n/core';
import { PausedError } from './paused';
import { hasSession, readSession, writeSession } from './session';

const REFRESH_MARGIN_MS = 30_000;
const TIMEOUT_MS = 20_000;

/** Our server didn't answer, or answered with a fault of its own. */
export class UnreachableError extends UserError {
  constructor() {
    super(msg('error.serverUnreachable'));
  }
}

export async function workerUrl(): Promise<string> {
  const url = await getSetting('backend.workerUrl', DEFAULT_WORKER_URL);
  if (!url) throw new PausedError('auth', 'no credits server configured in this build');
  return url;
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const url = `${await workerUrl()}${path}`;
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null);
  if (!res || res.status >= 500) throw new UnreachableError();
  return res;
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

// ------------------------------------------------------------- session ---

async function usableToken(rejected?: string): Promise<string | null> {
  const access = (await readSession())?.access;
  const expiresAt = await getSetting<number>('entitlement.expiresAt', 0);
  return access && access !== rejected && expiresAt > Date.now() + REFRESH_MARGIN_MS ? access : null;
}

// A refresh token works once. The panel, a settings page and a run can all
// need a new access token at the same moment, and the second to use the same
// refresh token would be signed out — so one refreshes and the rest wait.
async function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  if (!locks) return work();
  return await locks.request('entitlement-refresh', work) as T;
}

/** rejected: a token the server just refused, however fresh it looks. */
export async function ensureAccessToken(rejected?: string): Promise<string> {
  return (await usableToken(rejected)) ?? oneAtATime(async () => {
    const fresh = await usableToken(rejected);
    if (fresh) return fresh;

    const refresh = (await readSession())?.refresh;
    if (!refresh) throw new PausedError('auth', 'not signed in');
    const res = await request('/auth/refresh', json({ refresh_token: refresh }));
    if (res.status === 400 || res.status === 401) {
      await signOut();
      throw new PausedError('auth', 'session expired — sign in again');
    }
    if (!res.ok) throw new UnreachableError();
    const body = await res.json();
    await storeTokenPair(body);
    return body.access_token as string;
  });
}

export async function storeTokenPair(body: {
  access_token: string; refresh_token: string; expires_in: number; credits_remaining?: number;
}): Promise<void> {
  await writeSession({ access: body.access_token, refresh: body.refresh_token });
  await setSetting('entitlement.expiresAt', Date.now() + body.expires_in * 1000);
  if (typeof body.credits_remaining === 'number') {
    await setSetting('entitlement.creditsRemaining', body.credits_remaining);
  }
}

// The session is over; what the account held stays, for the meter.
async function signOut(): Promise<void> {
  await writeSession(null);
}

// What this computer keeps about the account: a copy of our server's, read
// again at the next sign-in.
const ACCOUNT_COPY = [
  'entitlement.expiresAt', 'entitlement.plan', 'entitlement.creditsRemaining',
  'entitlement.licence', 'entitlement.freeRun',
];

/** The user signs out (Settings › Account): the session and the copy of the
 *  account go; the account, its credits and licence stay on our server, and
 *  automations, history and API keys stay here. */
export async function signOutHere(): Promise<null> {
  await oneAtATime(async () => {
    await signOut();
    for (const key of ACCOUNT_COPY) await setSetting(key, null);
  });
  return null;
}

export async function isSignedIn(): Promise<boolean> {
  return hasSession();
}

async function authed(path: string, init: RequestInit = {}): Promise<Response> {
  const attempt = (token: string) => request(path, {
    ...init, headers: { ...init.headers, authorization: `Bearer ${token}` },
  });
  const token = await ensureAccessToken();
  const res = await attempt(token);
  const second = res.status === 401 ? await attempt(await ensureAccessToken(token)) : res;
  if (second.status === 401) throw new PausedError('auth', 'sign in again');
  return second;
}

// ------------------------------------------------------------- sign-in ---

export interface DeviceCode {
  device_code: string; user_code: string; verify_url: string; interval: number; expires_in: number;
}

export async function startSignIn(): Promise<DeviceCode> {
  const res = await request('/auth/device', { method: 'POST' });
  if (!res.ok) throw new UnreachableError();
  return await res.json() as DeviceCode;
}

/** Has the code been confirmed in the browser tab? 'done' is signed in. */
export async function pollSignIn(deviceCode: string): Promise<'pending' | 'expired' | 'done'> {
  const res = await request('/auth/device/token', json({ device_code: deviceCode }));
  if (res.status === 428) return 'pending';
  if (!res.ok) return 'expired';
  await storeTokenPair(await res.json());
  await refreshEntitlementSnapshot().catch(() => {});
  return 'done';
}

// ------------------------------------------------- what the account holds ---

// Advisory snapshot for the meter (§8.1b: the server ledger is authoritative).
export async function refreshEntitlementSnapshot(): Promise<void> {
  const res = await authed('/v1/me');
  if (!res.ok) return;
  const me = await res.json();
  await setSetting('entitlement.creditsRemaining', me.credits_remaining);
  // The plan drives the meter denominator and the Account label (§9.4).
  if (typeof me.plan === 'string') await setSetting('entitlement.plan', me.plan);
  if (typeof me.licence === 'boolean') await setSetting('entitlement.licence', me.licence);
  if (typeof me.byok_free_run_available === 'boolean') {
    await setSetting('entitlement.freeRun', me.byok_free_run_available);
  }
}

// ---------------------------------------------------------- run starts ---

/**
 * Asks our server whether a run may start, once per run. On credits it takes
 * RUN_START_CREDITS; on the user's own key it wants a licence, or uses up the
 * one free run. Returns the credits taken.
 */
export async function claimRunStart(mode: BillingTier): Promise<number> {
  if (mode === 'mock') return 0;
  // The E2E harness runs on the developer's key without an account.
  if (import.meta.env.DEV && mode === 'byok' && !(await isSignedIn())) return 0;

  let res: Response;
  try {
    res = await authed('/v1/runs/start', json({ mode }));
  } catch (err) {
    // A paid licence keeps working while our server is down.
    if (mode === 'byok' && err instanceof UnreachableError && await getSetting('entitlement.licence', false)) return 0;
    throw err;
  }
  if (mode === 'byok') {
    if (res.status !== 402 && !res.ok) throw new UnreachableError();
    const freeRun = res.ok && (await res.json()).free_run === true;
    await setSetting('entitlement.freeRun', false);
    await setSetting('entitlement.licence', res.ok && !freeRun);
    if (!res.ok) throw new PausedError('licence', 'a licence is needed');
    return 0;
  }
  if (res.status === 402) throw new PausedError('credits', 'out of credits');
  if (!res.ok) throw new UnreachableError();
  await setSetting('entitlement.creditsRemaining', (await res.json()).credits_remaining);
  return RUN_START_CREDITS;
}

// ------------------------------------------------------------ deleting ---

/** Erases the account on our server, with its credits and licence. */
export async function deleteServerAccount(): Promise<void> {
  const res = await authed('/v1/me', { method: 'DELETE' });
  if (!res.ok) throw new UnreachableError();
  await signOut();
}

// -------------------------------------------------------------- buying ---

/** The Paddle checkout page for this account, to open in a tab. */
export async function startCheckout(product: Product): Promise<string> {
  const res = await authed('/v1/checkout', json({ product }));
  if (!res.ok) throw new UnreachableError();
  return (await res.json()).url as string;
}

export async function fetchOffers(): Promise<Offers | null> {
  const res = await request('/offers');
  return res.ok ? parseOffers(await res.json()) : null;
}

// Remote model/price config (§7.6) — a provider price change must not
// require a Web Store review cycle. It prices credits runs only: an own-key
// user's model is their own choice (src/llm/models.ts).
export async function fetchRemoteConfig(): Promise<void> {
  try {
    const res = await request('/config');
    if (res.ok) await setSetting('model.hosted', await res.json());
  } catch { /* offline — defaults apply */ }
}
