// The hosted-tier backend (spec §8). One hono app, three runtimes:
// local dev server (dev.ts), vitest, and Cloud Run (server.ts).
//
// Routes:
//   POST /auth/device          — device-code start (§8.1b)
//   POST /auth/device/token    — extension polling (428 pending)
//   POST /auth/device/confirm  — the sign-in page's confirmation
//   POST /auth/refresh         — rotating refresh
//   GET  /v1/me                — entitlement snapshot for the extension
//   DELETE /v1/me              — erases the account and everything we hold on it
//   POST /v1/runs/start        — may this run start? takes the 1-credit minimum
//   POST /v1/checkout          — opens a Paddle checkout
//   POST /webhooks/paddle      — payments and refunds
//   GET  /offers               — what is for sale (public)
//   POST /v1/chat/completions  — OpenAI proxy with atomic debit (§8.3)
//   GET  /config               — what a call costs (§7.6), without the model's name
//   POST /test/*               — dev-only helpers (ENVIRONMENT !== production)
//
// Logging discipline (§8.4): metadata only. Prompt content is NEVER logged.
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { Store } from './store.js';
import { issueTokenPair, rotateRefreshToken, verifyAccessToken } from './auth.js';
import { IpLimiter, clientAddress } from './iplimit.js';
import {
  DEFAULT_PRICE, MC_PER_CREDIT, millicreditsFor, toCredits, toMillicredits, type PriceConfig, type UsageObject,
} from './meter.js';
import { OFFERS, applyPaddleEvent, createCheckout, validSignature, type PaddleConfig, type PaddleEvent } from './paddle.js';
import { RateLimiter, DEFAULT_QUOTA, type QuotaConfig } from './ratelimit.js';
import { DEFAULT_LIMITS, estimateUsage, readUsage, sanitizeMessages, upstreamBody, type ProxyLimits } from './proxy.js';

export interface VerifiedIdentity { uid: string; email: string; emailVerified: boolean }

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
  /** Checks a Firebase ID token; null when it isn't valid. Without it,
   *  production refuses every sign-in. */
  verifyIdToken?: (idToken: string) => Promise<VerifiedIdentity | null>;
  /** Deletes the person's Firebase sign-in record. Must accept one that is
   *  already gone. */
  deleteIdentity?: (uid: string) => Promise<void>;
  /** Without it the payment routes answer 503. */
  paddle?: PaddleConfig;
  /** Sign-ins an address may start, and confirm, per hour. */
  signInsPerHour?: number;
}

const DEVICE_CODE_TTL_MS = 10 * 60 * 1000;
const POLL_INTERVAL_S = 3;
const SIGN_INS_PER_HOUR = 10;
/** Every credits-mode run costs at least 1 credit, taken when it starts. */
const RUN_FEE_MC = MC_PER_CREDIT;

function userCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const raw = [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/** The two things the extension reads from the provider's reply. The rest,
 *  the model's name and the provider's own ids included, stays here. */
function answerFor(data: Record<string, unknown>, usage: UsageObject) {
  const choice = (data.choices as Array<{ message?: { content?: unknown } }> | undefined)?.[0];
  const cached = usage.prompt_tokens_details?.cached_tokens;
  return {
    choices: [{ message: { role: 'assistant', content: choice?.message?.content ?? '' } }],
    // The extension meters from this usage, so it is the one we charged.
    usage: {
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      ...(cached ? { prompt_tokens_details: { cached_tokens: cached } } : {}),
    },
  };
}

export function createApp(cfg: BackendConfig) {
  const app = new Hono();
  const limiter = new RateLimiter(cfg.quota ?? DEFAULT_QUOTA);
  const price = cfg.price ?? DEFAULT_PRICE;
  const limits = cfg.limits ?? DEFAULT_LIMITS;
  const openAiUrl = cfg.openAiUrl ?? 'https://api.openai.com/v1/chat/completions';
  const isDev = cfg.environment !== 'production';
  const verifyUrl = cfg.verifyUrl ?? 'http://localhost:8787';
  const starts = new IpLimiter(cfg.signInsPerHour ?? SIGN_INS_PER_HOUR);
  const confirmations = new IpLimiter(cfg.signInsPerHour ?? SIGN_INS_PER_HOUR);

  // Local development has no proxy in front, so no address and no limit.
  function overLimit(c: Context, limiterFor: IpLimiter): boolean {
    const address = clientAddress(c.req.header('x-forwarded-for')) ?? (isDev ? null : 'unknown');
    return address !== null && !limiterFor.allow(address);
  }

  app.use('*', cors());

  app.get('/health', (c) => c.text('ok'));

  // ------------------------------------------------------------ auth ---
  app.post('/auth/device', async (c) => {
    if (overLimit(c, starts)) return c.json({ error: 'too many sign-ins, try again later' }, 429);
    const code = userCode();
    const row = await cfg.store.createDeviceCode(code, DEVICE_CODE_TTL_MS);
    return c.json({
      device_code: row.deviceCode,
      user_code: code,
      verify_url: `${verifyUrl}/verify?code=${code}`,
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

  // The sign-in page's confirmation step. Production takes the email from a
  // verified Firebase ID token and never from the body: taking it on trust
  // would let anyone sign in as any account (and its credits), or mint
  // unlimited trial accounts. Local dev accepts the email as sent.
  app.post('/auth/device/confirm', async (c) => {
    if (overLimit(c, confirmations)) return c.json({ error: 'too many sign-ins, try again later' }, 429);
    const body = await c.req.json().catch(() => null) ?? {};
    const userCode = typeof body.user_code === 'string' ? body.user_code : '';
    let identity: { email: string; uid?: string };
    if (isDev) {
      if (!userCode || !body.email) return c.json({ error: 'user_code and email required' }, 400);
      identity = { email: String(body.email) };
    } else {
      if (!cfg.verifyIdToken) return c.json({ error: 'sign-in is not configured' }, 501);
      if (!userCode || typeof body.id_token !== 'string' || !body.id_token) {
        return c.json({ error: 'user_code and id_token required' }, 400);
      }
      const verified = await cfg.verifyIdToken(body.id_token);
      if (!verified?.email || !verified.emailVerified) return c.json({ error: 'sign-in could not be verified' }, 401);
      identity = { email: verified.email.trim().toLowerCase(), uid: verified.uid };
    }
    const row = await cfg.store.getDeviceCodeByUserCode(userCode);
    if (!row || row.expiresAt < Date.now() || row.status !== 'pending') {
      return c.json({ error: 'invalid or expired code' }, 400);
    }
    const user = await cfg.store.createUser(identity.email, identity.uid);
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
    // An access token outlives its account by up to 15 minutes, on another computer.
    if (!auth || !(await cfg.store.getUser(auth.sub))) return c.json({ error: 'unauthorized' }, 401);
    const account = await cfg.store.getAccount(auth.sub);
    return c.json({
      user_id: auth.sub, plan: account.plan, credits_remaining: toCredits(account.balanceMc),
      licence: account.licence !== null, byok_free_run_available: !account.byokFreeRunUsed,
    });
  });

  // Erases everything, credits and licence included. Paddle keeps its own
  // records of what it sold. The sign-in record goes first, because the account
  // is where its id is kept. Every part can be repeated, so after a failure the
  // person asks again.
  app.delete('/v1/me', async (c) => {
    const auth = await authed(c);
    if (!auth) return c.json({ error: 'unauthorized' }, 401);
    const user = await cfg.store.getUser(auth.sub);
    if (user?.firebaseUid) await cfg.deleteIdentity?.(user.firebaseUid);
    await cfg.store.deleteUser(auth.sub);
    return c.json({ deleted: true });
  });

  // Called once, before a run's first step.
  app.post('/v1/runs/start', async (c) => {
    const auth = await authed(c);
    if (!auth) return c.json({ error: 'unauthorized' }, 401);
    const { mode } = await c.req.json().catch(() => null) ?? {};

    if (mode === 'byok') {
      const claim = await cfg.store.claimOwnKeyRun(auth.sub);
      if (claim === 'refused') return c.json({ error: 'licence_required', offer: 'licence' }, 402);
      return c.json({ free_run: claim === 'free_run' });
    }
    if (mode !== 'hosted') return c.json({ error: 'mode must be hosted or byok' }, 400);

    const balance = await cfg.store.getBalance(auth.sub);
    if (balance.balanceMc <= 0) return c.json({ error: 'insufficient_credits', offer: 'credits' }, 402);
    const left = await cfg.store.charge(auth.sub, RUN_FEE_MC);
    if (left === null) return c.json({ error: 'unauthorized' }, 401);
    await cfg.store.addLedger({
      userId: auth.sub, ts: Date.now(), model: 'run-fee',
      promptTokens: 0, cachedTokens: 0, completionTokens: 0, costMc: RUN_FEE_MC,
    });
    return c.json({ credits_remaining: toCredits(left) });
  });

  // Public. Which model runs credits mode is ours to know (PROJECT.md rule 13).
  app.get('/config', (c) => {
    const { model: _, ...prices } = price;
    return c.json(prices);
  });

  // ---------------------------------------------------------- payments ---
  app.get('/offers', (c) => c.json(OFFERS));

  app.post('/v1/checkout', async (c) => {
    const auth = await authed(c);
    if (!auth) return c.json({ error: 'unauthorized' }, 401);
    const { product } = await c.req.json().catch(() => null) ?? {};
    if (product !== 'credits' && product !== 'licence') {
      return c.json({ error: 'product must be credits or licence' }, 400);
    }
    if (!cfg.paddle) return c.json({ error: 'payments are not configured' }, 503);
    // Never sell to an account that has just been deleted.
    if (!(await cfg.store.getUser(auth.sub))) return c.json({ error: 'unauthorized' }, 401);
    try {
      return c.json({ url: await createCheckout(cfg.paddle, auth.sub, product) });
    } catch (err) {
      console.error('[paddle] checkout failed:', err instanceof Error ? err.message : 'unknown error');
      return c.json({ error: 'checkout is unavailable' }, 502);
    }
  });

  // Anyone can call this, so nothing in it counts until the signature does.
  app.post('/webhooks/paddle', bodyLimit({ maxSize: 1024 * 1024 }), async (c) => {
    if (!cfg.paddle) return c.json({ error: 'payments are not configured' }, 503);
    const raw = await c.req.text();
    if (!validSignature(c.req.header('paddle-signature'), raw, cfg.paddle.webhookSecret)) {
      return c.json({ error: 'invalid signature' }, 401);
    }
    const outcome = await applyPaddleEvent(cfg.store, cfg.paddle, JSON.parse(raw) as PaddleEvent);
    // Paddle sends an event again until it gets a 200.
    return c.json({ outcome }, outcome === 'retry' ? 503 : 200);
  });

  // ------------------------------------------------------------- proxy ---
  app.post('/v1/chat/completions', async (c) => {
    const auth = await authed(c);
    if (!auth) return c.json({ error: 'unauthorized' }, 401);

    const quota = limiter.checkRequest(auth.sub);
    if (!quota.allowed) {
      // An alert in Google Cloud matches the "daily spend ceiling" text.
      console.warn('[proxy] refused:', quota.reason, auth.sub.slice(0, 8));
      return c.json({ error: quota.reason }, 429);
    }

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
    const left = await cfg.store.charge(auth.sub, costMc);
    limiter.recordSpend(auth.sub, costMc);

    // Metadata only (§8.4) — never prompt content. Nothing is written about an
    // account deleted while the call was running.
    if (left !== null) await cfg.store.addLedger({
      userId: auth.sub, ts: Date.now(), model: price.model,
      promptTokens: usage.prompt_tokens,
      cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
      completionTokens: usage.completion_tokens,
      costMc, latencyMs, ...(reported ? {} : { estimated: true }),
    });

    if (!data) return c.json({ error: 'upstream reply could not be read' }, 502);
    return c.json(answerFor(data, usage));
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
