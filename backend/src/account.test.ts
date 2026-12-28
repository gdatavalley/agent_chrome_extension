// The routes around an account: production sign-in with a verified ID token,
// the per-address limit, what the extension is told, and starting a run.
import { describe, it, expect } from 'vitest';
import { createApp, type BackendConfig, type VerifiedIdentity } from './app';
import { IpLimiter, clientAddress, network } from './iplimit';
import { MemoryStore } from './store';

const PEOPLE: Record<string, VerifiedIdentity> = {
  'token-ana': { uid: 'uid-ana', email: 'Ana@Example.com', emailVerified: true },
  'token-unverified': { uid: 'uid-x', email: 'ana@example.com', emailVerified: false },
  'token-no-email': { uid: 'uid-y', email: '', emailVerified: true },
};

function production(store = new MemoryStore(), extra: Partial<BackendConfig> = {}) {
  const app = createApp({
    store, jwtSecret: 'test-secret', openAiKey: 'unused', environment: 'production',
    verifyUrl: 'https://pages.example', verifyIdToken: async (t) => PEOPLE[t] ?? null, ...extra,
  });
  const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(`http://x${path}`, {
      method, headers: { 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const post = (path: string, body?: unknown, headers?: Record<string, string>) => send('POST', path, body ?? {}, headers);
  const signIn = async (idToken = 'token-ana') => {
    const device = await (await post('/auth/device')).json();
    expect((await post('/auth/device/confirm', { user_code: device.user_code, id_token: idToken })).status).toBe(200);
    const tokens = await (await post('/auth/device/token', { device_code: device.device_code })).json();
    const auth = { authorization: `Bearer ${tokens.access_token}` };
    const me = async () => (await send('GET', '/v1/me', undefined, auth)).json();
    return { auth, me, id: (await me()).user_id as string };
  };
  return { app, store, send, post, signIn };
}

describe('production sign-in', () => {
  it('signs in with a verified token and points at the hosted page', async () => {
    const { post, store, signIn } = production();
    const device = await (await post('/auth/device')).json();
    expect(device.verify_url).toBe(`https://pages.example/verify?code=${device.user_code}`);
    const { id } = await signIn();
    expect(await store.getUser(id)).toMatchObject({ email: 'ana@example.com', firebaseUid: 'uid-ana' });
  });

  it('takes the email from the token, never from the body', async () => {
    const { post, store } = production();
    const victim = await store.createUser('victim@example.com');
    const device = await (await post('/auth/device')).json();
    await post('/auth/device/confirm', { user_code: device.user_code, id_token: 'token-ana', email: 'victim@example.com' });
    expect((await store.getDeviceCode(device.device_code))?.userId).not.toBe(victim.id);
  });

  it('refuses a missing, invalid or unverified token, and the code stays unused', async () => {
    const { post, store } = production();
    const { user_code, device_code } = await (await post('/auth/device')).json();
    expect((await post('/auth/device/confirm', { user_code, email: 'ana@example.com' })).status).toBe(400);
    expect((await post('/auth/device/confirm', { user_code, id_token: { a: 1 } })).status).toBe(400);
    for (const id_token of ['forged', 'token-unverified', 'token-no-email']) {
      expect((await post('/auth/device/confirm', { user_code, id_token })).status).toBe(401);
    }
    expect((await store.getDeviceCode(device_code))?.status).toBe('pending');
  });

  it('a code is confirmed once, and a wrong one opens no account', async () => {
    const { post, store } = production();
    expect((await post('/auth/device/confirm', { user_code: 'AAAA-2222', id_token: 'token-ana' })).status).toBe(400);
    const { user_code } = await (await post('/auth/device')).json();
    expect((await post('/auth/device/confirm', { user_code, id_token: 'token-ana' })).status).toBe(200);
    expect((await post('/auth/device/confirm', { user_code, id_token: 'token-ana' })).status).toBe(400);
    expect(await store.getDeviceCodeByUserCode('AAAA-2222')).toBeNull();
  });

  it('signing in again keeps the account and gives no second trial', async () => {
    const { store, signIn } = production();
    const first = await signIn();
    await store.charge(first.id, 9_000);
    const second = await signIn();
    expect(second.id).toBe(first.id);
    expect((await second.me()).credits_remaining).toBe(1);
  });

  it('limits sign-ins per address, whatever the caller puts in the header', async () => {
    const { post } = production(undefined, { signInsPerHour: 2 });
    const from = (ip: string) => ({ 'x-forwarded-for': ip });
    expect((await post('/auth/device', {}, from('1.1.1.1'))).status).toBe(200);
    expect((await post('/auth/device', {}, from('9.9.9.9, 1.1.1.1'))).status).toBe(200);
    expect((await post('/auth/device', {}, from('8.8.8.8, 1.1.1.1'))).status).toBe(429);
    expect((await post('/auth/device', {}, from('2.2.2.2'))).status).toBe(200);
    // Confirmations have their own count.
    const confirm = () => post('/auth/device/confirm', { user_code: 'AAAA-2222', id_token: 'forged' }, from('1.1.1.1'));
    expect([(await confirm()).status, (await confirm()).status, (await confirm()).status]).toEqual([401, 401, 429]);
  });
});

describe('address limiter', () => {
  it('counts an IPv6 /64 as one address', () => {
    expect(network('2001:db8:1:2:3:4:5:6')).toBe(network('2001:0db8:1:2::9'));
    expect(network('2001:db8:1:3::1')).not.toBe(network('2001:db8:1:2::1'));
    expect(network('::ffff:1.2.3.4')).toBe('1.2.3.4');
  });

  it('reads the last forwarded entry, or nothing without a proxy', () => {
    expect(clientAddress('6.6.6.6, 1.2.3.4')).toBe('1.2.3.4');
    expect(clientAddress(undefined)).toBeNull();
    expect(clientAddress('')).toBeNull();
  });

  it('opens again when the window ends, and stays bounded in memory', async () => {
    const limiter = new IpLimiter(1, 20);
    expect([limiter.allow('a'), limiter.allow('a')]).toEqual([true, false]);
    await new Promise((r) => setTimeout(r, 40));
    expect(limiter.allow('a')).toBe(true);
    const busy = new IpLimiter(1);
    for (let i = 0; i < 10_500; i++) busy.allow(`10.0.${i >> 8}.${i & 255}`);
    expect((busy as unknown as { windows: Map<string, unknown> }).windows.size).toBeLessThanOrEqual(10_000);
  });
});

describe('deleting the account', () => {
  const remove = (send: ReturnType<typeof production>['send'], auth?: Record<string, string>) =>
    send('DELETE', '/v1/me', undefined, auth);

  it('needs the account to be signed in', async () => {
    const { send, store, signIn } = production();
    const { id } = await signIn();
    expect((await remove(send)).status).toBe(401);
    expect((await remove(send, { authorization: 'Bearer nope' })).status).toBe(401);
    expect(await store.getUser(id)).not.toBeNull();
  });

  it('erases the account and the sign-in record, credits and licence included', async () => {
    const identities: string[] = [];
    const { send, store, signIn, post } = production(undefined, { deleteIdentity: async (uid) => { identities.push(uid); } });
    const { auth, id } = await signIn();
    await store.topUp(id, 3_000_000, 'txn_1');
    await store.grantLicence(id, 'txn_2');
    const res = await remove(send, auth);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });
    expect(identities).toEqual(['uid-ana']);
    expect(await store.getUser(id)).toBeNull();
    expect(await store.getPayment('txn_1')).toBeNull();

    // The access token is still good for some minutes: it finds nothing, sells
    // nothing and starts nothing. Deleting again is fine.
    expect((await send('GET', '/v1/me', undefined, auth)).status).toBe(401);
    expect((await post('/v1/runs/start', { mode: 'hosted' }, auth)).status).toBe(402);
    expect((await post('/v1/runs/start', { mode: 'byok' }, auth)).status).toBe(402);
    expect((await remove(send, auth)).status).toBe(200);
    expect(identities).toHaveLength(1);
    expect(store.ledgerRows).toEqual([]);

    const again = await signIn();
    expect(again.id).not.toBe(id);
    expect(await again.me()).toMatchObject({ credits_remaining: 10, licence: false });
  });

  it('ends every session of the account', async () => {
    const { send, post, signIn } = production();
    const device = await (await post('/auth/device')).json();
    await post('/auth/device/confirm', { user_code: device.user_code, id_token: 'token-ana' });
    const elsewhere = await (await post('/auth/device/token', { device_code: device.device_code })).json();
    await remove(send, (await signIn()).auth);
    expect((await post('/auth/refresh', { refresh_token: elsewhere.refresh_token })).status).toBe(401);
  });

  it('keeps the account when the sign-in record cannot be deleted, so it can be asked again', async () => {
    let down = true;
    const { send, store, signIn } = production(undefined, { deleteIdentity: async () => { if (down) throw new Error('down'); } });
    const { auth, id } = await signIn();
    expect((await remove(send, auth)).status).toBe(500);
    expect(await store.getUser(id)).not.toBeNull();
    down = false;
    expect((await remove(send, auth)).status).toBe(200);
    expect(await store.getUser(id)).toBeNull();
  });

  it('the extension may send it from any page', async () => {
    const res = await production().app.request('http://x/v1/me', {
      method: 'OPTIONS',
      headers: { origin: 'chrome-extension://abc', 'access-control-request-method': 'DELETE', 'access-control-request-headers': 'authorization' },
    });
    expect(res.headers.get('access-control-allow-methods')).toContain('DELETE');
    expect(res.headers.get('access-control-allow-headers')).toContain('authorization');
  });
});

describe('what the extension is told', () => {
  it('/v1/me describes a new account', async () => {
    const { id, me } = await production().signIn();
    expect(await me()).toEqual({
      user_id: id, plan: 'trial', credits_remaining: 10, licence: false, byok_free_run_available: true,
    });
  });

  it('/offers is public', async () => {
    const res = await production().send('GET', '/offers');
    expect(await res.json()).toEqual({
      credits: { credits: 3000, eur: 6.99, usd: 6.99 }, licence: { eur: 15.99, usd: 15.99 },
    });
  });
});

describe('starting a run', () => {
  it('needs a signed-in account and a known mode', async () => {
    const { post, signIn } = production();
    expect((await post('/v1/runs/start', { mode: 'hosted' })).status).toBe(401);
    const { auth, me } = await signIn();
    expect((await post('/v1/runs/start', { mode: 'free' }, auth)).status).toBe(400);
    expect((await post('/v1/runs/start', null, auth)).status).toBe(400);
    expect((await me()).credits_remaining).toBe(10);
  });

  it('a credits run costs 1 credit at the start, with a ledger row', async () => {
    const { post, store, signIn } = production();
    const { auth, id } = await signIn();
    const res = await post('/v1/runs/start', { mode: 'hosted' }, auth);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ credits_remaining: 9 });
    expect(store.ledgerRows).toEqual([expect.objectContaining({ userId: id, model: 'run-fee', costMc: 1_000 })]);
  });

  it('a credits run is refused with nothing left', async () => {
    const { post, store, signIn } = production(new MemoryStore({ trialMc: 1_000 }));
    const { auth, id } = await signIn();
    expect((await post('/v1/runs/start', { mode: 'hosted' }, auth)).status).toBe(200);
    const res = await post('/v1/runs/start', { mode: 'hosted' }, auth);
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual({ error: 'insufficient_credits', offer: 'credits' });
    expect((await store.getBalance(id)).balanceMc).toBe(0);
  });

  it('an own-key run uses the free run, then needs the licence, and costs no credits', async () => {
    const { post, store, signIn } = production();
    const { auth, id, me } = await signIn();
    const start = () => post('/v1/runs/start', { mode: 'byok' }, auth);
    expect(await (await start()).json()).toEqual({ free_run: true });
    expect((await me()).byok_free_run_available).toBe(false);
    const refused = await start();
    expect(refused.status).toBe(402);
    expect(await refused.json()).toEqual({ error: 'licence_required', offer: 'licence' });
    await store.grantLicence(id, 'txn_1');
    const licensed = await start();
    expect(licensed.status).toBe(200);
    expect(await licensed.json()).toEqual({ free_run: false });
    expect(await me()).toMatchObject({ licence: true, credits_remaining: 10 });
  });
});
