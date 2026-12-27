// Payments through Paddle, the merchant of record: opening a checkout, checking
// that a webhook really comes from Paddle, and applying it to the account.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { MC_PER_CREDIT } from './meter.js';
import type { Store } from './store.js';

export interface PaddleConfig {
  apiKey: string;
  webhookSecret: string;
  priceCredits: string;
  priceLicence: string;
  /** https://sandbox-api.paddle.com or https://api.paddle.com */
  apiUrl: string;
}

export type Product = 'credits' | 'licence';

/** What we sell. The amounts charged live in Paddle; these are for display. */
export const OFFERS = {
  credits: { credits: 3000, eur: 6.99, usd: 6.99 },
  licence: { eur: 15.99, usd: 15.99 },
} as const;

const PACK_MC = OFFERS.credits.credits * MC_PER_CREDIT;
const MAX_SKEW_S = 5 * 60;

/**
 * Creates a transaction and returns the page where the customer pays it: the
 * account's default payment link in Paddle, which is our /pay page. Naming the
 * page here instead would need its domain approved first, sandbox included.
 */
export async function createCheckout(cfg: PaddleConfig, userId: string, product: Product): Promise<string> {
  const res = await fetch(`${cfg.apiUrl}/transactions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      items: [{ price_id: product === 'credits' ? cfg.priceCredits : cfg.priceLicence, quantity: 1 }],
      custom_data: { user_id: userId, product },
    }),
  });
  const body = await res.json().catch(() => null) as
    { data?: { checkout?: { url?: string } }; error?: { code?: string } } | null;
  const url = body?.data?.checkout?.url;
  if (!res.ok || !url) throw new Error(`paddle ${res.status} ${body?.error?.code ?? 'no checkout url'}`);
  return url;
}

/** `Paddle-Signature: ts=…;h1=…`, an HMAC-SHA256 of `ts:rawBody`. */
export function validSignature(
  header: string | undefined, rawBody: string, secret: string, nowMs = Date.now(),
): boolean {
  const parts = (header ?? '').split(';').map((p) => p.trim().split('='));
  const ts = parts.find(([k]) => k === 'ts')?.[1] ?? '';
  if (!/^\d+$/.test(ts) || Math.abs(nowMs / 1000 - Number(ts)) > MAX_SKEW_S) return false;
  const expected = createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest();
  // There can be more than one h1 while the secret is being rotated.
  return parts.some(([k, v]) => {
    if (k !== 'h1' || !v || !/^[0-9a-f]{64}$/i.test(v)) return false;
    return timingSafeEqual(Buffer.from(v, 'hex'), expected);
  });
}

interface Totals { subtotal?: string; tax?: string; total?: string }
export interface PaddleEvent {
  event_type?: string;
  data?: {
    id?: string;
    // transaction.completed
    custom_data?: { user_id?: unknown } | null;
    items?: Array<{ price?: { id?: string } | null; quantity?: number }>;
    details?: { totals?: Totals };
    // adjustment.*
    transaction_id?: string; action?: string; status?: string; totals?: Totals;
  };
}

/**
 * Applies one event. `retry` means we can't handle it yet and Paddle should
 * send it again. Every step is idempotent: Paddle repeats events, and doesn't
 * promise their order.
 */
export async function applyPaddleEvent(
  store: Store, cfg: PaddleConfig, event: PaddleEvent,
): Promise<'done' | 'ignored' | 'retry'> {
  switch (event.event_type) {
    case 'transaction.completed': return completed(store, cfg, event.data ?? {});
    // A refund that needs no approval, and every chargeback, only ever sends
    // `created`; one that waited for approval becomes approved in `updated`.
    case 'adjustment.created':
    case 'adjustment.updated': return adjusted(store, event.data ?? {});
    default: return 'ignored';
  }
}

async function completed(store: Store, cfg: PaddleConfig, data: NonNullable<PaddleEvent['data']>) {
  // What was bought comes from the price paid, not from custom_data: a checkout
  // opened from someone's own page could claim any product there.
  const count = (priceId: string) => (data.items ?? [])
    .filter((i) => i.price?.id === priceId)
    .reduce((n, i) => n + (Number.isInteger(i.quantity) ? i.quantity! : 0), 0);
  const packs = count(cfg.priceCredits);
  const licences = count(cfg.priceLicence);
  if (!data.id || (!packs && !licences)) return 'ignored';

  const userId = data.custom_data?.user_id;
  const user = typeof userId === 'string' && userId ? await store.getUser(userId) : null;
  if (!user || (packs && licences)) {
    // Paid, but we can't tell what to give to whom. Retrying won't help.
    console.error('[paddle] payment needs a manual look', data.id, user ? 'mixed products' : 'unknown account');
    return 'ignored';
  }

  const totals = data.details?.totals;
  const paid = Number(totals?.total) - Number(totals?.tax);
  const paidMinor = Number.isFinite(paid) ? paid : undefined;
  if (packs) {
    await store.topUp(user.id, packs * PACK_MC, data.id, paidMinor);
    // Also on a repeat, in case the first delivery stopped between the two.
    await store.setPlan(user.id, 'credits');
  } else {
    await store.grantLicence(user.id, data.id, paidMinor);
  }
  return 'done';
}

async function adjusted(store: Store, data: NonNullable<PaddleEvent['data']>) {
  if (data.action === 'chargeback_reverse') {
    console.warn('[paddle] chargeback reversed; give the purchase back by hand', data.transaction_id);
    return 'ignored';
  }
  if (data.action !== 'refund' && data.action !== 'chargeback') return 'ignored';
  if (data.status !== 'approved' || !data.id || !data.transaction_id) return 'ignored';

  // Before tax. It is 0 when only the tax was given back (a business that sent
  // its VAT number later), and then the customer keeps what they bought.
  const refunded = Math.abs(Number(data.totals?.subtotal));
  if (refunded === 0) return 'ignored';

  const payment = await store.getPayment(data.transaction_id);
  if (!payment) {
    // Or one whose account has been deleted since. We can't tell which, and
    // Paddle stops asking by itself after three days.
    console.warn('[paddle] refund for a payment we do not have', data.transaction_id);
    return 'retry';
  }
  if (payment.product === 'licence') {
    await store.revokeLicence(payment.userId, payment.reference);
    return 'done';
  }
  const share = payment.paidMinor && Number.isFinite(refunded) ? Math.min(1, refunded / payment.paidMinor) : 1;
  const amountMc = Math.round(payment.amountMc * share);
  if (amountMc > 0) await store.topUp(payment.userId, -amountMc, data.id);
  return 'done';
}
