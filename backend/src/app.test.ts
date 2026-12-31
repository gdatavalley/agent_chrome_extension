// End-to-end app test: device-code sign-in → token → entitled proxy call →
// exact charge → out-of-credits, plus everything the proxy must refuse or
// strip. The upstream OpenAI is a local stub whose reply each test can set.
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { inspect } from 'node:util';
import { createApp } from './app';
import { MemoryStore } from './store';

const FAKE_COMPLETION = {
  id: 'chatcmpl-test',
  model: 'gpt-6-luna-2026-11-05',
  system_fingerprint: 'fp_test',
  choices: [{ message: { role: 'assistant', content: '{"action":"done","outcome":"ok"}' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 9000, completion_tokens: 60, prompt_tokens_details: { cached_tokens: 2000 } },
};
// 7000 uncached ($0.0007) + 2000 cached ($0.00002) + 60 out ($0.00003) = $0.00075
const FAKE_COST_MC = 750;

const MESSAGES = [
  { role: 'system', content: 'You are a browser agent.' },
  { role: 'user', content: [{ type: 'text', text: 'Page state…' }] },
];

let upstream: Server;
let upstreamUrl: string;
let upstreamCalls: Array<Record<string, unknown>>;
let upstreamAuth: Array<string | undefined>;
let nextReply: string;
let nextStatus: number;
let beforeReply: () => void | Promise<void>;

beforeAll(async () => {
  upstream = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      upstreamCalls.push(JSON.parse(body));
      upstreamAuth.push(req.headers.authorization);
      await beforeReply();
      res.statusCode = nextStatus;
      res.setHeader('content-type', 'application/json');
      res.end(nextReply);
    });
  });
  await new Promise<void>((r) => upstream.listen(0, '127.0.0.1', r));
  upstreamUrl = `http://127.0.0.1:${(upstream.address() as { port: number }).port}/v1/chat/completions`;
});

afterAll(() => upstream.close());

beforeEach(() => {
  upstreamCalls = [];
  upstreamAuth = [];
  beforeReply = () => {};
  nextReply = JSON.stringify(FAKE_COMPLETION);
  nextStatus = 200;
});

function makeApp(store: MemoryStore, extra: Partial<Parameters<typeof createApp>[0]> = {}) {
  return createApp({
    store,
    jwtSecret: 'test-secret',
    openAiKey: 'fake-upstream-key',
    openAiUrl: upstreamUrl,
    environment: 'development',
    ...extra,
  });
}

async function signIn(app: ReturnType<typeof createApp>): Promise<{ access: string; refresh: string; userId: string }> {
  const device = await (await app.request('http://x/auth/device', { method: 'POST' })).json();
  expect(device.user_code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

  // Polling while pending returns 428.
  const pending = await app.request('http://x/auth/device/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ device_code: device.device_code }),
  });
  expect(pending.status).toBe(428);

  await app.request('http://x/test/confirm', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ user_code: device.user_code }),
  });

  const tokenRes = await app.request('http://x/auth/device/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ device_code: device.device_code }),
  });
  expect(tokenRes.status).toBe(200);
  const tokens = await tokenRes.json();
  const me = await (await app.request('http://x/v1/me', {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  })).json();
  return { access: tokens.access_token, refresh: tokens.refresh_token, userId: me.user_id };
}

function call(app: ReturnType<typeof createApp>, access: string, body: unknown) {
  return app.request('http://x/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` },
    body: JSON.stringify(body),
  });
}

describe('hosted backend, end to end', () => {
  it('device-code sign-in issues tokens and the 10-credit trial', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access, userId } = await signIn(app);
    expect((await store.getBalance(userId)).balanceMc).toBe(10_000);
    const me = await (await app.request('http://x/v1/me', { headers: { authorization: `Bearer ${access}` } })).json();
    expect(me.credits_remaining).toBe(10);
  });

  it('proxies a call, pins the model server-side, and charges the exact cost', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access, userId } = await signIn(app);
    const res = await call(app, access, { model: 'gpt-5.6', messages: MESSAGES }); // client model is ignored (§7.4)
    expect(res.status).toBe(200);
    expect((await res.json()).choices[0].message.content).toContain('done');

    expect(upstreamCalls[0]?.model).toBe('gpt-6-luna');
    expect(upstreamCalls[0]?.reasoning_effort).toBe('low');

    expect((await store.getBalance(userId)).balanceMc).toBe(10_000 - FAKE_COST_MC);
    const ledger = store.ledgerRows.filter((r) => r.userId === userId);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.costMc).toBe(FAKE_COST_MC);
    expect(ledger[0]?.estimated).toBeUndefined();
  });

  it('never says which model runs credits mode', async () => {
    const app = makeApp(new MemoryStore());
    const { access } = await signIn(app);
    const config = await (await app.request('http://x/config')).text();
    expect(JSON.parse(config)).toMatchObject({ inputPer1M: 0.1, cachedInputPer1M: 0.01, outputPer1M: 0.5, reasoningEffort: 'low' });
    const res = await call(app, access, { messages: MESSAGES });
    const reply = await res.text();
    expect(JSON.parse(reply)).toEqual({
      choices: [{ message: { role: 'assistant', content: FAKE_COMPLETION.choices[0]!.message.content } }],
      usage: FAKE_COMPLETION.usage,
    });
    for (const [what, sent] of [['config', config], ['reply', reply], ['headers', JSON.stringify([...res.headers])]]) {
      expect(sent, what).not.toMatch(/gpt|luna|openai|chatcmpl|fp_test/i);
    }
  });

  it('forwards only the fields the agent needs, whatever the client sends', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access } = await signIn(app);
    await call(app, access, {
      messages: MESSAGES,
      stream: true, n: 8, service_tier: 'priority', max_completion_tokens: 1_000_000,
      tools: [{ type: 'function', function: { name: 'x' } }], web_search_options: {},
      audio: { voice: 'alloy' }, modalities: ['audio'], logprobs: true, temperature: 2,
    });
    const sent = upstreamCalls[0]!;
    expect(Object.keys(sent).sort()).toEqual([
      'max_completion_tokens', 'messages', 'model', 'prompt_cache_options', 'reasoning_effort', 'response_format',
      'store', 'stream',
    ]);
    expect(sent.stream).toBe(false);
    expect(sent.max_completion_tokens).toBe(8_000);
    expect(sent.store).toBe(false);
    expect(sent.prompt_cache_options).toEqual({ mode: 'explicit' }); // no paid cache writes
    expect(sent.response_format).toEqual({ type: 'json_object' });
  });

  it('strips unknown fields inside messages too', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access } = await signIn(app);
    await call(app, access, {
      messages: [{ role: 'user', content: 'hi', name: 'x', tool_calls: [{ id: '1' }] }],
    });
    expect(upstreamCalls[0]?.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it('refuses a prompt over the size cap without calling the provider', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access, userId } = await signIn(app);
    const res = await call(app, access, { messages: [{ role: 'user', content: 'x'.repeat(250_001) }] });
    expect(res.status).toBe(413);
    expect(upstreamCalls).toHaveLength(0);
    expect((await store.getBalance(userId)).balanceMc).toBe(10_000);
  });

  it('refuses remote image URLs and too many images', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access } = await signIn(app);
    const remote = await call(app, access, {
      messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'https://example.com/a.jpg' } }] }],
    });
    expect(remote.status).toBe(400);
    const img = { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } };
    const many = await call(app, access, { messages: [{ role: 'user', content: [img, img, img] }] });
    expect(many.status).toBe(413);
    expect(upstreamCalls).toHaveLength(0);
  });

  it('refuses a request without messages', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access } = await signIn(app);
    expect((await call(app, access, { messages: [] })).status).toBe(400);
    expect((await call(app, access, {})).status).toBe(400);
  });

  it('charges an estimate, never zero, when the provider sends no usage', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access, userId } = await signIn(app);
    nextReply = JSON.stringify({ ...FAKE_COMPLETION, usage: undefined });
    const res = await call(app, access, { messages: MESSAGES });
    expect(res.status).toBe(200);
    const data = await res.json();
    // The extension meters from this usage, so it carries the estimate.
    expect(data.usage.prompt_tokens).toBeGreaterThan(0);
    const row = store.ledgerRows.find((r) => r.userId === userId)!;
    expect(row.estimated).toBe(true);
    expect(row.costMc).toBeGreaterThan(0);
    expect((await store.getBalance(userId)).balanceMc).toBe(10_000 - row.costMc);
  });

  it('charges an unreadable reply and reports it as an error', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access, userId } = await signIn(app);
    nextReply = 'data: {"partial": tr';
    const res = await call(app, access, { messages: MESSAGES });
    expect(res.status).toBe(502);
    expect((await store.getBalance(userId)).balanceMc).toBeLessThan(10_000);
  });

  it('a call that overdraws is charged in full; the next call gets 402', async () => {
    const store = new MemoryStore({ trialMc: 1 });
    const app = makeApp(store);
    const { access, userId } = await signIn(app);
    expect((await call(app, access, { messages: MESSAGES })).status).toBe(200);
    expect((await store.getBalance(userId)).balanceMc).toBe(1 - FAKE_COST_MC);
    const refused = await call(app, access, { messages: MESSAGES });
    expect(refused.status).toBe(402);
    expect(upstreamCalls).toHaveLength(1);
  });

  it('keeps and logs nothing of what was asked, seen or answered', async () => {
    const store = new MemoryStore();
    const logged: unknown[] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const)
      .map((m) => vi.spyOn(console, m).mockImplementation((...args) => { logged.push(args); }));
    try {
      const app = makeApp(store);
      const { access, userId } = await signIn(app);
      await store.topUp(userId, 1_000_000, 'pay_1'); // enough for every call
      const ask = [
        { role: 'system', content: 'CANARY-task pay the invoices on https://canary-site.test/account' },
        { role: 'user', content: [
          { type: 'text', text: 'CANARY-page IBAN IT60X0542811101000000123456' },
          { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,CANARYscreenshot' } },
        ] },
      ];
      // An ordinary reply, one without usage, an unreadable one, and an error.
      const reply = { ...FAKE_COMPLETION, choices: [{ message: { role: 'assistant', content: 'CANARY-answer' } }] };
      const replies = [JSON.stringify(reply), JSON.stringify({ choices: reply.choices }), 'CANARY-not json', '{"error":{"message":"CANARY-error"}}'];
      for (nextReply of replies) await call(app, access, { messages: ask });
      expect(upstreamCalls).toHaveLength(replies.length);
      expect(JSON.stringify(upstreamCalls)).toMatch(/CANARY-task.*CANARY-page.*CANARYscreenshot/);
      const kept = inspect(store, { depth: Infinity, maxArrayLength: Infinity, maxStringLength: Infinity });
      expect(kept).toContain('promptTokens');
      expect(kept).not.toMatch(/canary/i);
      expect(logged.length).toBeGreaterThan(0);
      expect(inspect(logged, { depth: Infinity, maxStringLength: Infinity })).not.toMatch(/canary/i);
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });

  it('sends our own key to the provider only: never in a reply, a log or the store', async () => {
    // Made up, and put together here so no scanner mistakes it for a real key.
    const KEY = ['sk', 'proj', 'CANARYourUpstreamKey0123456789abcdef'].join('-');
    const store = new MemoryStore();
    const logged: unknown[] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const)
      .map((m) => vi.spyOn(console, m).mockImplementation((...args) => { logged.push(args); }));
    try {
      const app = makeApp(store, { openAiKey: KEY });
      const { access, userId } = await signIn(app);
      await store.topUp(userId, 1_000_000, 'pay_1');
      // Providers repeat a key in their refusals ("Incorrect API key provided:
      // sk-…"), and a broken reply can hold anything.
      const replies: Array<[number, string]> = [
        [200, JSON.stringify(FAKE_COMPLETION)],
        [401, JSON.stringify({ error: { message: `Incorrect API key provided: ${KEY}`, code: 'invalid_api_key' } })],
        [403, JSON.stringify({ error: { message: `Key ${KEY} may not use this model` } })],
        [429, JSON.stringify({ error: { message: `Rate limit reached for key ${KEY}` } })],
        [500, `server error while serving ${KEY}`],
        [200, `not json ${KEY}`],
      ];
      const seen: unknown[] = [];
      for ([nextStatus, nextReply] of replies) {
        const res = await call(app, access, { messages: MESSAGES });
        seen.push(res.status, [...res.headers], await res.text());
      }
      expect(upstreamAuth).toEqual(replies.map(() => `Bearer ${KEY}`));
      expect(JSON.stringify(upstreamCalls)).not.toContain('CANARYourUpstreamKey');
      const out = inspect({ seen, logged, store }, { depth: Infinity, maxArrayLength: Infinity, maxStringLength: Infinity });
      expect(out).toContain('upstream 401');
      expect(out).not.toContain('CANARYourUpstreamKey');
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });

  it('an account deleted while its call was running stays deleted', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { access, userId } = await signIn(app);
    beforeReply = () => store.deleteUser(userId);
    expect((await call(app, access, { messages: MESSAGES })).status).toBe(200);
    expect(await store.getUser(userId)).toBeNull();
    expect(await store.getBalance(userId)).toMatchObject({ balanceMc: 0 });
    expect(store.ledgerRows).toEqual([]);
    expect((await call(app, access, { messages: MESSAGES })).status).toBe(402);
    expect(upstreamCalls).toHaveLength(1);
  });

  it('the daily spend ceiling blocks further calls', async () => {
    const store = new MemoryStore();
    const app = makeApp(store, { quota: { requestsPerHour: 100, requestsPerDay: 100, dailyCeilingMc: 1_000 } });
    const { access } = await signIn(app);
    expect((await call(app, access, { messages: MESSAGES })).status).toBe(200); // 750 spent
    expect((await call(app, access, { messages: MESSAGES })).status).toBe(200); // 1500 spent
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await call(app, access, { messages: MESSAGES })).status).toBe(429);
    expect(upstreamCalls).toHaveLength(2);
    // The production alert looks for this text.
    expect(warn.mock.calls.flat().join(' ')).toContain('daily spend ceiling');
    warn.mockRestore();
  });

  it('production refuses an unverified device confirmation', async () => {
    const store = new MemoryStore();
    const app = makeApp(store, { environment: 'production' });
    const device = await (await app.request('http://x/auth/device', { method: 'POST' })).json();
    const res = await app.request('http://x/auth/device/confirm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user_code: device.user_code, email: 'someone@example.com' }),
    });
    expect(res.status).toBe(501);
    // And the test helpers don't exist there.
    expect((await app.request('http://x/test/confirm', { method: 'POST' })).status).toBe(404);
  });

  it('refresh rotates and the old refresh token is rejected on replay', async () => {
    const store = new MemoryStore();
    const app = makeApp(store);
    const { refresh } = await signIn(app);
    const rotated = await app.request('http://x/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    expect(rotated.status).toBe(200);

    const replay = await app.request('http://x/auth/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    expect(replay.status).toBe(401);
  });
});
