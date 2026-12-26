// The hosted-tier backend (spec §8). One hono app, three runtimes:
// local dev server (dev.ts), vitest, and the Cloudflare Worker (index.ts).
//
// Routes:
//   POST /auth/device          — device-code start (§8.1b)
//   POST /auth/device/token    — extension polling (428 pending)
//   POST /auth/device/confirm  — web-app confirmation after sign-in
//   POST /auth/refresh         — rotating refresh
//   GET  /v1/me                — entitlement snapshot for the extension
//   POST /v1/chat/completions  — OpenAI proxy with atomic debit (§8.3)
//   GET  /config               — remote model/price config (§7.6)
//   POST /test/*               — dev-only helpers (ENVIRONMENT !== production)
//
// Logging discipline (§8.4): metadata only. Prompt content is NEVER logged.
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { Store } from './store';
import { issueTokenPair, rotateRefreshToken, verifyAccessToken } from './auth';
import { DEFAULT_PRICE, millicreditsFor, toCredits, toMillicredits, type PriceConfig } from './meter';
import { RateLimiter, DEFAULT_QUOTA, type QuotaConfig } from './ratelimit';
import { DEFAULT_LIMITS, estimateUsage, readUsage, sanitizeMessages, upstreamBody, type ProxyLimits } from './proxy';

export interface BackendConfig {
  store: Store;
  jwtSecret: string;
  openAiKey: string;
  openAiUrl?: string;
  verifyUrl?: string;
  price?: PriceConfig;
  quota?: QuotaConfig;
  environment?: 'development' | 'production';
  limits?: ProxyLimits;
}

const DEVICE_CODE_TTL_MS = 10 * 60 * 1000;
const POLL_INTERVAL_S = 3;

function userCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const raw = [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function createApp(cfg: BackendConfig) {
  const app = new Hono();
  const limiter = new RateLimiter(cfg.quota ?? DEFAULT_QUOTA);
  const price = cfg.price ?? DEFAULT_PRICE;
  const limits = cfg.limits ?? DEFAULT_LIMITS;
  const openAiUrl = cfg.openAiUrl ?? 'https://api.openai.com/v1/chat/completions';
  const isDev = cfg.environment !== 'production';

  app.use('*', cors());

  app.get('/health', (c) => c.text('ok'));

  // ------------------------------------------------------------ auth ---
  app.post('/auth/device', async (c) => {
    const code = userCode();
    const row = await cfg.store.createDeviceCode(code, DEVICE_CODE_TTL_MS);
    return c.json({
      device_code: row.deviceCode,
      user_code: code,
      verify_url: `${cfg.verifyUrl ?? 'http://localhost:8787'}/verify?code=${code}`,
      interval: POLL_INTERVAL_S,
      expires_in: DEVICE_CODE_TTL_MS / 1000,
    });
  });

  app.post('/auth/device/token', async (c) => {
    const { device_code } = await c.req.json().catch(() => ({}));
    if (!device_code) return c.json({ error: 'device_code required' }, 400);
    const row = await cfg.store.getDeviceCode(device_code);
    if (!row || row.expiresAt < Date.now()) return c.json({ error: 'expired_token' }, 410);
    if (row.status === 'pending') return c.json({ error: 'authorization_pending' }, 428);
    if (row.status === 'consumed') return c.json({ error: 'invalid_grant' }, 400);

    await cfg.store.updateDeviceCode(device_code, { status: 'consumed' });
    const user = await cfg.store.getUser(row.userId!);
    if (!user) return c.json({ error: 'invalid_grant' }, 400);
    const balance = await cfg.store.getBalance(user.id);
    return c.json(await issueTokenPair(cfg.store, user, balance, cfg.jwtSecret));
  });

  // The web app's confirmation step. Local dev: the email is accepted as sent.
  // Production refuses until the sign-in page exists and this route checks a
  // verified sign-in: taking the email on trust would let anyone sign in as
  // any account (and its credits), or mint unlimited trial accounts.
  app.post('/auth/device/confirm', async (c) => {
    if (!isDev) return c.json({ error: 'sign-in is not configured' }, 501);
    const { user_code, email } = await c.req.json().catch(() => ({}));
    if (!user_code || !email) return c.json({ error: 'user_code and email required' }, 400);
    const row = await cfg.store.getDeviceCodeByUserCode(user_code);
    if (!row || row.expiresAt < Date.now() || row.status !== 'pending') {
      return c.json({ error: 'invalid or expired code' }, 400);
    }
    const user = await cfg.store.createUser(String(email));
    await cfg.store.updateDeviceCode(row.deviceCode, { status: 'confirmed', userId: user.id });
    return c.json({ confirmed: true });
  });

  app.post('/auth/refresh', async (c) => {
    const { refresh_token } = await c.req.json().catch(() => ({}));
    if (!refresh_token) return c.json({ error: 'refresh_token required' }, 400);
    const pair = await rotateRefreshToken(cfg.store, refresh_token, cfg.jwtSecret);
    if (!pair) return c.json({ error: 'invalid_grant' }, 401);
    return c.json(pair);
  });

  // --------------------------------------------------------- entitlement ---
  async function authed(c: Context) {
    const header = c.req.header('authorization') ?? '';
    const token = header.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    return verifyAccessToken(token, cfg.jwtSecret);
  }

  app.get('/v1/me', async (c) => {
    const auth = await authed(c);
    if (!auth) return c.json({ error: 'unauthorized' }, 401);
    const balance = await cfg.store.getBalance(auth.sub);
    return c.json({ user_id: auth.sub, plan: balance.plan, credits_remaining: toCredits(balance.balanceMc) });
  });

  app.get('/config', (c) => c.json(price));

  // ------------------------------------------------------------- proxy ---
  app.post('/v1/chat/completions', async (c) => {
    const auth = await authed(c);
    if (!auth) return c.json({ error: 'unauthorized' }, 401);

    const quota = limiter.checkRequest(auth.sub);
    if (!quota.allowed) return c.json({ error: quota.reason }, 429);

    // A call is only started with credit left. The call itself may take the
    // balance below zero (we can't know its cost in advance); the overdraw is
    // at most one call, capped by the limits below, and the next top-up pays it.
    const balance = await cfg.store.getBalance(auth.sub);
    if (balance.balanceMc <= 0) {
      return c.json({ error: 'insufficient_credits', credits_remaining: toCredits(balance.balanceMc) }, 402);
    }

    // Rebuilt from the fields the agent needs; the model string and settings
    // come from our config (§7.6), never the client.
    const clean = sanitizeMessages(await c.req.json().catch(() => null), limits);
    if (!clean.ok) return c.json({ error: clean.error }, clean.status);

    const t0 = Date.now();
    console.log('[proxy] → upstream call for user', auth.sub.slice(0, 8));
    const res = await fetch(openAiUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.openAiKey}` },
      body: JSON.stringify(upstreamBody(clean.messages, price.model, price.reasoningEffort, limits)),
    });
    const latencyMs = Date.now() - t0;
    console.log('[proxy] ← upstream', res.status, 'in', latencyMs, 'ms');

    if (!res.ok) {
      // The provider doesn't bill a refused call. Pass the status on without
      // our internals.
      return c.json({ error: `upstream ${res.status}` }, res.status === 401 ? 502 : res.status as 400);
    }

    // From here the provider has billed us, so the call is charged whatever
    // happens next. Missing usage is charged as a deliberately high estimate,
    // never as zero.
    const text = await res.text();
    let data: Record<string, unknown> | null = null;
    try { data = JSON.parse(text); } catch { /* charged below as an estimate */ }
    const reported = readUsage(data);
    const usage = reported ?? estimateUsage(clean.textChars, clean.images, text.length);
    if (!reported) console.warn('[proxy] upstream reply had no usage; charging an estimate', { user: auth.sub.slice(0, 8) });

    const costMc = millicreditsFor(usage, price);
    await cfg.store.charge(auth.sub, costMc);
    limiter.recordSpend(auth.sub, costMc);

    // Metadata only (§8.4) — never prompt content.
    await cfg.store.addLedger({
      userId: auth.sub, ts: Date.now(), model: price.model,
      promptTokens: usage.prompt_tokens,
      cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
      completionTokens: usage.completion_tokens,
      costMc, latencyMs, ...(reported ? {} : { estimated: true }),
    });

    if (!data) return c.json({ error: 'upstream reply could not be read' }, 502);
    // The extension meters from this usage, so it must match what we charged.
    if (!reported) data.usage = usage;
    return c.json(data);
  });

  // ------------------------------------------------------------ dev-only ---
  if (isDev) {
    // Instantly confirm a device code (skips the web-app round trip in E2E).
    app.post('/test/confirm', async (c) => {
      const { user_code } = await c.req.json().catch(() => ({}));
      const row = await cfg.store.getDeviceCodeByUserCode(user_code ?? '');
      if (!row || row.status !== 'pending') return c.json({ error: 'no pending code' }, 400);
      const user = await cfg.store.createUser('e2e@localhost.dev');
      await cfg.store.updateDeviceCode(row.deviceCode, { status: 'confirmed', userId: user.id });
      return c.json({ confirmed: true, user_id: user.id });
    });

    app.post('/test/credits', async (c) => {
      const { user_id, amount } = await c.req.json().catch(() => ({}));
      if (!user_id || typeof amount !== 'number') return c.json({ error: 'user_id and amount required' }, 400);
      // Amounts are in credits; each call is its own payment reference.
      const out = await cfg.store.topUp(user_id, toMillicredits(amount), `test:${crypto.randomUUID()}`);
      return c.json({ balance: toCredits(out.balanceMc) });
    });

    app.get('/test/balance/:userId', async (c) => {
      const row = await cfg.store.getBalance(c.req.param('userId'));
      return c.json({ ...row, balance: toCredits(row.balanceMc) });
    });
  }

  return app;
}
