// The extension's side of the account: refreshing the session, asking whether
// a run may start, and showing what is left. The server's side is tested in
// backend/src.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../src/memory/db', () => ({
  db: {},
  getSetting: async (key: string, fallback: unknown) => (settings.has(key) ? settings.get(key) : fallback),
  setSetting: async (key: string, value: unknown) => { settings.set(key, value); },
}));
// Stands in for Web Crypto: reversible, and never the text it was given.
vi.mock('../src/shared/crypto', () => ({
  encryptText: async (text: string) => ({ ciphertext: [...new TextEncoder().encode(text)].map((b) => b ^ 0x5a), iv: [7] }),
  decryptText: async (ciphertext: number[]) => new TextDecoder().decode(new Uint8Array(ciphertext.map((b) => b ^ 0x5a))),
}));

import { claimRunStart, ensureAccessToken, isSignedIn, pollSignIn, refreshEntitlementSnapshot, signOutHere, UnreachableError } from '../src/llm/entitlement';
import { pausedAs, PausedError } from '../src/llm/paused';
import { readSession, sealOldSession } from '../src/llm/session';
import { hostedProvider, ownKeyProvider, type CallArgs } from '../src/llm/router';
import { PROVIDERS } from '../src/llm/providers';
import { buysInDollars, parseOffers, priceLabel, DEFAULT_OFFERS } from '../src/shared/offers';
import { creditHeadline, creditSubline, meterFraction } from '../src/ui/shared';
import { DEFAULT_MODEL, type MeterStats } from '../src/shared/types';

type Call = { path: string; auth: string | null; body: unknown };
let calls: Call[] = [];
type Reply = (call: Call) => Response | Error;

function server(reply: Reply): void {
  calls = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const call = {
      path: url.replace('https://api.test', ''),
      auth: new Headers(init.headers).get('authorization'),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    await Promise.resolve();
    const out = reply(call);
    if (out instanceof Error) throw out;
    return out;
  });
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const pair = (n: number) => ({ access_token: `access-${n}`, refresh_token: `refresh-${n}`, expires_in: 900, credits_remaining: 10 });
const kind = (p: Promise<unknown>) => p.then(() => 'ok', (err: unknown) => (err instanceof PausedError ? err.kind : err instanceof UnreachableError ? 'unreachable' : String(err)));

beforeEach(() => {
  settings.clear();
  settings.set('backend.workerUrl', 'https://api.test');
  settings.set('entitlement.accessToken', 'access-0');
  settings.set('entitlement.refreshToken', 'refresh-0');
  settings.set('entitlement.expiresAt', Date.now() + 600_000);
  // One lock holder at a time, as in Chrome.
  let last: Promise<unknown> = Promise.resolve();
  vi.stubGlobal('navigator', {
    language: 'en-GB',
    locks: { request: (_name: string, work: () => Promise<unknown>) => (last = last.then(work, work)) },
  });
});

describe('the session', () => {
  it('uses a refresh token once, however many ask at the same time', async () => {
    settings.set('entitlement.expiresAt', Date.now() - 1);
    server(({ body }) => ((body as { refresh_token: string }).refresh_token === 'refresh-0' ? json(pair(1)) : json({}, 401)));
    expect(await Promise.all([ensureAccessToken(), ensureAccessToken(), ensureAccessToken()])).toEqual(['access-1', 'access-1', 'access-1']);
    expect(calls).toHaveLength(1);
    expect(await readSession()).toEqual({ access: 'access-1', refresh: 'refresh-1' });
  });

  it('keeps the tokens encrypted, and takes over the ones an earlier version left', async () => {
    // Signed in on an earlier version: the tokens are in the clear until the
    // update encrypts them, and work all the while.
    expect(await isSignedIn()).toBe(true);
    expect(await ensureAccessToken()).toBe('access-0');
    await sealOldSession();
    expect(settings.get('entitlement.refreshToken')).toBeNull();
    expect(settings.get('entitlement.accessToken')).toBeNull();
    expect(settings.get('entitlement.signedIn')).toBe(true);
    expect(await readSession()).toEqual({ access: 'access-0', refresh: 'refresh-0' });

    settings.set('entitlement.expiresAt', 0);
    server(() => json(pair(1)));
    await ensureAccessToken();
    const stored = JSON.stringify([...settings.values()]);
    for (const token of ['access-0', 'refresh-0', 'access-1', 'refresh-1']) expect(stored).not.toContain(token);
    expect(await readSession()).toEqual({ access: 'access-1', refresh: 'refresh-1' });

    // Unreadable on this computer (the encryption key is gone): signed out.
    settings.set('entitlement.session', { ciphertext: [1, 2, 3], iv: [7] });
    expect(await readSession()).toBeNull();
    server(() => json({}, 401));
    expect(await kind(ensureAccessToken())).toBe('auth');
  });

  it('signs out only when the server refuses the refresh token', async () => {
    settings.set('entitlement.expiresAt', 0);
    server(() => json({}, 503));
    expect(await kind(ensureAccessToken())).toBe('unreachable');
    server(() => new TypeError('Failed to fetch'));
    expect(await kind(ensureAccessToken())).toBe('unreachable');
    expect(await isSignedIn()).toBe(true);
    server(() => json({ error: 'invalid_grant' }, 401));
    expect(await kind(ensureAccessToken())).toBe('auth');
    expect(await isSignedIn()).toBe(false);
  });

  it('signing out forgets the session and the copy of the account, and nothing else', async () => {
    await sealOldSession();
    settings.set('entitlement.plan', 'credits');
    settings.set('entitlement.creditsRemaining', 2500);
    settings.set('entitlement.licence', true);
    settings.set('entitlement.freeRun', false);
    settings.set('llm.mode', 'byok');
    settings.set('llm.keyId', 'key-1');
    server(() => json({}));
    expect(await isSignedIn()).toBe(true);
    expect(await signOutHere()).toBeNull();
    expect(await isSignedIn()).toBe(false);
    expect(await readSession()).toBeNull();
    for (const key of ['entitlement.plan', 'entitlement.creditsRemaining', 'entitlement.licence', 'entitlement.freeRun', 'entitlement.expiresAt']) {
      expect(settings.get(key), key).toBeNull();
    }
    // The own-key setup stays, and nothing was asked of our server.
    expect(settings.get('llm.mode')).toBe('byok');
    expect(settings.get('llm.keyId')).toBe('key-1');
    expect(calls).toHaveLength(0);
    // Signed out, no run starts until the user signs in again.
    vi.stubEnv('DEV', false);
    expect(await kind(claimRunStart('hosted'))).toBe('auth');
    expect(await kind(claimRunStart('byok'))).toBe('auth');
    vi.unstubAllEnvs();
  });

  it('replaces an access token the server refuses before its time', async () => {
    server(({ path, auth }) => (path === '/auth/refresh' ? json(pair(1))
      : auth === 'Bearer access-1' ? json({ plan: 'credits', credits_remaining: 3001.674, licence: true, byok_free_run_available: false }) : json({}, 401)));
    await refreshEntitlementSnapshot();
    expect(calls.map((c) => c.path)).toEqual(['/v1/me', '/auth/refresh', '/v1/me']);
    expect(settings.get('entitlement.creditsRemaining')).toBe(3001.674);
    expect(settings.get('entitlement.plan')).toBe('credits');
    expect(settings.get('entitlement.licence')).toBe(true);
    expect(settings.get('entitlement.freeRun')).toBe(false);
  });

  it('polls a sign-in to the end', async () => {
    settings.delete('entitlement.refreshToken');
    server(() => json({}, 428));
    expect(await pollSignIn('d')).toBe('pending');
    server(() => json({}, 410));
    expect(await pollSignIn('d')).toBe('expired');
    server(({ path }) => (path === '/auth/device/token' ? json(pair(2)) : json({ plan: 'trial', credits_remaining: 10 })));
    expect(await pollSignIn('d')).toBe('done');
    expect(await isSignedIn()).toBe(true);
  });
});

describe('starting a run', () => {
  it('takes one credit on credits and keeps the new balance', async () => {
    server(() => json({ credits_remaining: 9 }));
    expect(await claimRunStart('hosted')).toBe(1);
    expect(calls).toEqual([{ path: '/v1/runs/start', auth: 'Bearer access-0', body: { mode: 'hosted' } }]);
    expect(settings.get('entitlement.creditsRemaining')).toBe(9);
  });

  it('waits for credits when there are none', async () => {
    server(() => json({ error: 'insufficient_credits' }, 402));
    expect(await kind(claimRunStart('hosted'))).toBe('credits');
  });

  it('on their own key: one free run, then a licence', async () => {
    server(() => json({ free_run: true }));
    expect(await claimRunStart('byok')).toBe(0);
    expect(settings.get('entitlement.freeRun')).toBe(false);
    expect(settings.get('entitlement.licence')).toBe(false);
    server(() => json({ error: 'licence_required' }, 402));
    expect(await kind(claimRunStart('byok'))).toBe('licence');
    server(() => json({ free_run: false }));
    expect(await claimRunStart('byok')).toBe(0);
    expect(settings.get('entitlement.licence')).toBe(true);
  });

  it('a paid licence works while our server is down; nothing else starts', async () => {
    for (const down of [() => json({}, 503), () => new TypeError('Failed to fetch')]) {
      server(down);
      settings.set('entitlement.licence', true);
      expect(await kind(claimRunStart('byok'))).toBe('ok');
      settings.set('entitlement.licence', false);
      expect(await kind(claimRunStart('byok'))).toBe('unreachable');
      expect(await kind(claimRunStart('hosted'))).toBe('unreachable');
    }
  });

  it('a licence that was refunded stops working once the server says so', async () => {
    settings.set('entitlement.licence', true);
    server(() => json({ error: 'licence_required' }, 402));
    expect(await kind(claimRunStart('byok'))).toBe('licence');
    expect(settings.get('entitlement.licence')).toBe(false);
  });

  it('needs an account in a production build, on either mode', async () => {
    settings.delete('entitlement.accessToken');
    settings.delete('entitlement.refreshToken');
    server(() => json({}));
    vi.stubEnv('DEV', false);
    expect(await kind(claimRunStart('byok'))).toBe('auth');
    expect(await kind(claimRunStart('hosted'))).toBe('auth');
    vi.unstubAllEnvs();
    expect(await claimRunStart('byok')).toBe(0); // the harness on the developer's key
    expect(await claimRunStart('mock')).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('each reason to wait has its own state', () => {
    expect((['credits', 'licence', 'auth', 'key'] as const).map((k) => pausedAs(new PausedError(k, 'why'))))
      .toEqual([
        { state: 'paused:credits', error: 'why' }, { state: 'paused:licence', error: 'why' },
        { state: 'paused:auth', error: 'why' }, { state: 'paused:auth', error: 'key: why' },
      ]);
  });
});

describe('model calls', () => {
  const args = { prompt: { task: 't', readOnly: true, origins: [], maxSteps: 1, history: [], menu: '' }, model: DEFAULT_MODEL } as unknown as CallArgs;
  const answer = json.bind(null, { choices: [{ message: { content: '{"action":"done","outcome":"ok"}' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });

  it('on credits, a run outlives its access token', async () => {
    let current = 1;
    server(({ auth }) => (auth === `Bearer t${current}` ? answer() : json({}, 401)));
    const provider = hostedProvider('https://api.test', async (rejected) => (rejected ? `t${current}` : 't1'));
    await provider.call(args);
    current = 2; // 15 minutes later
    await provider.call(args);
    expect(calls.map((c) => c.auth)).toEqual(['Bearer t1', 'Bearer t1', 'Bearer t2']);
  });

  it('on credits, a second refusal means signing in again', async () => {
    server(() => json({}, 401));
    expect(await kind(hostedProvider('https://api.test', async () => 't').call(args))).toBe('auth');
  });

  it('on their own key, a refusal is about the key', async () => {
    server(() => json({}, 401));
    expect(await kind(ownKeyProvider(PROVIDERS.openai, 'sk-x').call(args))).toBe('key');
  });
});

describe('prices and balances', () => {
  it('shows euros, and dollars in the US', () => {
    expect(['Europe/Rome', 'Europe/London', 'America/Toronto', 'America/Sao_Paulo', 'Asia/Tokyo'].map(buysInDollars)).toEqual([false, false, false, false, false]);
    expect(['America/New_York', 'America/Indiana/Knox', 'Pacific/Honolulu', 'US/Pacific'].map(buysInDollars)).toEqual([true, true, true, true]);
    expect(priceLabel(DEFAULT_OFFERS.credits, false)).toBe('€6.99');
    expect(priceLabel(DEFAULT_OFFERS.licence, true)).toBe('$15.99');
  });

  it('ignores offers it cannot read', () => {
    expect(parseOffers(DEFAULT_OFFERS)).toEqual(DEFAULT_OFFERS);
    for (const bad of [null, {}, { credits: { credits: 3000, eur: 0, usd: 1 }, licence: { eur: 1, usd: 1 } }, 'x']) expect(parseOffers(bad)).toBeNull();
  });

  it('a new account reads "of 10", a bought balance just its credits', () => {
    expect(creditHeadline({ plan: 'trial', credits: 1.674 })).toBe('2 of 10 credits');
    expect(creditHeadline({ plan: 'credits', credits: 3001.674 })).toBe('3,002 credits');
    expect(creditHeadline({ plan: 'credits', credits: -2.4 })).toBe('0 credits');
    expect(meterFraction({ plan: 'credits', credits: 6000 })).toBe(1);
    expect(meterFraction({ plan: 'trial', credits: -1 })).toBe(0);
  });

  it('estimates only when the estimate says something', () => {
    const usual = { completedRuns: 5, ewmaCredits: 9.3 } as MeterStats;
    expect(creditSubline({ plan: 'trial', credits: 10 }, undefined)).toBe('');
    expect(creditSubline({ plan: 'trial', credits: 1 }, undefined)).toBe('running low');
    expect(creditSubline({ plan: 'credits', credits: 0 }, usual)).toBe('none left');
    expect(creditSubline({ plan: 'credits', credits: 3000 }, undefined)).toBe('roughly 65 more tasks like yours');
    expect(creditSubline({ plan: 'credits', credits: 3000 }, usual)).toBe('about 325 more tasks like yours');
  });
});
