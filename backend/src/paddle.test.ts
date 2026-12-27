// Payments: opening a checkout against a stub of Paddle's API, and what each
// webhook does to the account.
import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createApp } from './app';
import { issueTokenPair } from './auth';
import { validSignature, type PaddleConfig } from './paddle';
import { MemoryStore } from './store';

const SECRET = 'pdl_ntfset_test';
let paddleApi: Server;
let paddle: PaddleConfig;
let requests: Array<{ url?: string; auth?: string; body: unknown }>;
let reply: { status: number; body: unknown };

beforeAll(async () => {
  paddleApi = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      requests.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body) });
      res.statusCode = reply.status;
      res.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((r) => paddleApi.listen(0, '127.0.0.1', r));
  paddle = {
    apiKey: 'test-api-key', webhookSecret: SECRET, priceCredits: 'pri_credits', priceLicence: 'pri_licence',
    apiUrl: `http://127.0.0.1:${(paddleApi.address() as { port: number }).port}`,
  };
});
afterAll(() => paddleApi.close());
beforeEach(() => {
  requests = [];
  reply = { status: 201, body: { data: { id: 'txn_1', checkout: { url: 'https://pages.example/pay?_ptxn=txn_1' } } } };
});

async function setup(config: { paddle?: PaddleConfig } = { paddle }) {
  const store = new MemoryStore({ trialMc: 0 });
  const app = createApp({
    store, jwtSecret: 'test-secret', openAiKey: 'unused', environment: 'production',
    verifyUrl: 'https://pages.example', ...config,
  });
  const user = await store.createUser('ana@example.com');
  const { access_token } = await issueTokenPair(store, user, await store.getBalance(user.id), 'test-secret');
  const checkout = (body: unknown, token = access_token) => app.request('http://x/v1/checkout', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body),
  });
  const deliver = (event: unknown, header?: string) => {
    const raw = JSON.stringify(event);
    return app.request('http://x/webhooks/paddle', {
      method: 'POST', body: raw, headers: { 'paddle-signature': header ?? signature(raw) },
    });
  };
  return { store, user, checkout, deliver, account: () => store.getAccount(user.id) };
}

function signature(raw: string, ts = Math.floor(Date.now() / 1000), secret = SECRET): string {
  return `ts=${ts};h1=${createHmac('sha256', secret).update(`${ts}:${raw}`).digest('hex')}`;
}

const purchase = (userId: unknown, price = 'pri_credits', quantity = 1, id = 'txn_1') => ({
  event_type: 'transaction.completed',
  data: {
    id, custom_data: { user_id: userId, product: 'licence' }, // the price decides, not this
    items: [{ price: { id: price }, quantity }],
    details: { totals: { subtotal: '573', discount: '0', tax: '126', total: '699' } },
  },
});
const adjustment = (extra: object, type = 'adjustment.updated') => ({
  event_type: type,
  data: {
    id: 'adj_1', transaction_id: 'txn_1', action: 'refund', status: 'approved',
    totals: { subtotal: '573', tax: '126', total: '699' }, ...extra,
  },
});

describe('checkout', () => {
  it('creates a transaction for the signed-in account and returns its page', async () => {
    const { checkout, user } = await setup();
    const res = await checkout({ product: 'credits', user_id: 'someone-else' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: 'https://pages.example/pay?_ptxn=txn_1' });
    expect(requests).toEqual([{
      url: '/transactions', auth: 'Bearer test-api-key',
      body: {
        items: [{ price_id: 'pri_credits', quantity: 1 }],
        custom_data: { user_id: user.id, product: 'credits' },
      },
    }]);
    await checkout({ product: 'licence' });
    expect(requests[1]?.body).toMatchObject({ items: [{ price_id: 'pri_licence' }] });
  });

  it('refuses strangers and unknown products, and hides Paddle errors', async () => {
    const { checkout } = await setup();
    expect((await checkout({ product: 'credits' }, 'nope')).status).toBe(401);
    expect((await checkout({ product: 'gold' })).status).toBe(400);
    expect(requests).toHaveLength(0);
    reply = { status: 403, body: { error: { code: 'forbidden', detail: 'internal detail' } } };
    const res = await checkout({ product: 'credits' });
    expect(res.status).toBe(502);
    expect(await res.text()).not.toContain('internal detail');
  });

  it('answers 503 until Paddle is configured', async () => {
    const { checkout, deliver, user } = await setup({});
    expect((await checkout({ product: 'credits' })).status).toBe(503);
    expect((await deliver(purchase(user.id))).status).toBe(503);
  });
});

describe('webhook signature', () => {
  it('accepts only an intact body, signed with our secret, in the last 5 minutes', () => {
    const now = 1_766_000_000_000;
    const ts = now / 1000;
    expect(validSignature(signature('{}', ts), '{}', SECRET, now)).toBe(true);
    expect(validSignature(signature('{}', ts - 299), '{}', SECRET, now)).toBe(true);
    expect(validSignature(signature('{}', ts - 301), '{}', SECRET, now)).toBe(false);
    expect(validSignature(signature('{}', ts + 301), '{}', SECRET, now)).toBe(false);
    expect(validSignature(signature('{}', ts), '{ }', SECRET, now)).toBe(false);
    expect(validSignature(signature('{}', ts, 'other'), '{}', SECRET, now)).toBe(false);
    for (const bad of [undefined, '', 'ts=1', `ts=${ts}`, `ts=${ts};h1=`, `ts=${ts};h1=abcd`, 'h1=00;ts=x']) {
      expect(validSignature(bad, '{}', SECRET, now)).toBe(false);
    }
  });

  it('accepts either signature while the secret is being rotated', () => {
    const now = 1_766_000_000_000;
    const good = signature('{}', now / 1000);
    expect(validSignature(good.replace(';h1=', `;h1=${'0'.repeat(64)};h1=`), '{}', SECRET, now)).toBe(true);
  });

  it('an unsigned purchase changes nothing', async () => {
    const { deliver, user, account } = await setup();
    expect((await deliver(purchase(user.id), 'ts=1;h1=00')).status).toBe(401);
    expect((await account()).balanceMc).toBe(0);
  });
});

describe('purchases', () => {
  it('a credit pack adds 3,000 credits once, even when replayed', async () => {
    const { deliver, user, account } = await setup();
    for (let i = 0; i < 3; i++) expect((await deliver(purchase(user.id))).status).toBe(200);
    expect(await account()).toMatchObject({ balanceMc: 3_000_000, plan: 'credits', licence: null });
  });

  it('two packs in one payment add 6,000', async () => {
    const { deliver, user, account } = await setup();
    await deliver(purchase(user.id, 'pri_credits', 2));
    expect((await account()).balanceMc).toBe(6_000_000);
  });

  it('a licence sets the licence and leaves the credits alone', async () => {
    const { deliver, user, account } = await setup();
    expect((await deliver(purchase(user.id, 'pri_licence'))).status).toBe(200);
    expect(await account()).toMatchObject({ balanceMc: 0, plan: 'trial', licence: { reference: 'txn_1' } });
  });

  it('ignores other prices, unknown accounts and other events, with a 200', async () => {
    const { deliver, user, account, store } = await setup();
    for (const event of [
      purchase(user.id, 'pri_other'), purchase('nobody'), purchase(undefined), purchase({ $ne: 1 }),
      { event_type: 'transaction.paid', data: { id: 'txn_1' } }, { event_type: 'something.new' }, {},
    ]) expect((await deliver(event)).status).toBe(200);
    expect(await account()).toMatchObject({ balanceMc: 0, licence: null });
    expect(await store.getPayment('txn_1')).toBeNull();
  });
});

describe('after the account is deleted', () => {
  it('sells it nothing more', async () => {
    const { checkout, store, user } = await setup();
    await store.deleteUser(user.id);
    expect((await checkout({ product: 'credits' })).status).toBe(401);
    expect(requests).toHaveLength(0);
  });

  it('a late payment or refund does not bring it back', async () => {
    const { deliver, store, user } = await setup();
    await deliver(purchase(user.id));
    await store.deleteUser(user.id);
    expect((await deliver(purchase(user.id))).status).toBe(200);
    expect((await deliver(purchase(user.id, 'pri_licence', 1, 'txn_2'))).status).toBe(200);
    expect((await deliver(adjustment({}))).status).toBe(503); // could still be out of order
    expect(await store.getUser(user.id)).toBeNull();
    expect(await store.getPayment('txn_1')).toBeNull();
    expect(store.ledgerRows).toEqual([]);
  });
});

describe('refunds and chargebacks', () => {
  it('a full refund takes the credits back once, below zero if they were spent', async () => {
    const { deliver, user, account, store } = await setup();
    await deliver(purchase(user.id));
    await store.charge(user.id, 1_000_000);
    await deliver(adjustment({}));
    await deliver(adjustment({}));
    expect((await account()).balanceMc).toBe(-1_000_000);
  });

  it('a partial refund takes back the same share', async () => {
    const { deliver, user, account } = await setup();
    await deliver(purchase(user.id));
    await deliver(adjustment({ totals: { subtotal: '191', tax: '42', total: '233' } }));
    expect((await account()).balanceMc).toBe(2_000_000);
  });

  it('a chargeback counts as soon as it is created', async () => {
    const { deliver, user, account } = await setup();
    await deliver(purchase(user.id));
    await deliver(adjustment({ action: 'chargeback' }, 'adjustment.created'));
    expect((await account()).balanceMc).toBe(0);
  });

  it('a refund that is not approved, a warning, and a tax-only refund take nothing', async () => {
    const { deliver, user, account } = await setup();
    await deliver(purchase(user.id));
    for (const extra of [
      { status: 'pending_approval' }, { status: 'rejected' }, { status: 'reversed', action: 'chargeback' },
      { action: 'chargeback_warning' }, { action: 'credit' }, { action: 'chargeback_reverse' },
      { totals: { subtotal: '0', tax: '126', total: '126' } },
    ]) expect((await deliver(adjustment(extra))).status).toBe(200);
    expect((await account()).balanceMc).toBe(3_000_000);
  });

  it('a refunded licence is cleared, and a replayed purchase does not restore it', async () => {
    const { deliver, user, account } = await setup();
    await deliver(purchase(user.id, 'pri_licence'));
    await deliver(adjustment({}));
    await deliver(purchase(user.id, 'pri_licence'));
    expect((await account()).licence).toBeNull();
  });

  it('a refund that arrives before its purchase is asked for again', async () => {
    const { deliver, user, account } = await setup();
    expect((await deliver(adjustment({}))).status).toBe(503);
    await deliver(purchase(user.id));
    expect((await deliver(adjustment({}))).status).toBe(200);
    expect((await account()).balanceMc).toBe(0);
  });
});
