// What is for sale. The server's /offers is the authority; these are the same
// numbers (backend/src/paddle.ts), shown until it answers.
import { locale } from '../i18n/core';

export type Product = 'credits' | 'licence';

export interface Offers {
  credits: { credits: number; eur: number; usd: number };
  licence: { eur: number; usd: number };
}

export const DEFAULT_OFFERS: Offers = {
  credits: { credits: 3000, eur: 6.99, usd: 6.99 },
  licence: { eur: 15.99, usd: 15.99 },
};

/** Taken by the server when a credits run starts, on top of its steps (RUN_FEE_MC). */
export const RUN_START_CREDITS = 1;

const US_CITIES = new Set([
  'New_York', 'Detroit', 'Chicago', 'Menominee', 'Denver', 'Boise', 'Phoenix', 'Los_Angeles',
  'Anchorage', 'Juneau', 'Sitka', 'Metlakatla', 'Yakutat', 'Nome', 'Adak', 'Indianapolis', 'Louisville',
]);

// Buyers in the US pay in dollars, everyone else in euros. The time zone is
// only a good guess for the label: Paddle decides, and shows, the real one.
export function buysInDollars(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): boolean {
  const [area, city = ''] = (timeZone ?? '').split('/');
  if (area === 'US' || timeZone === 'Pacific/Honolulu') return true;
  return area === 'America' && (US_CITIES.has(city) || ['Indiana', 'Kentucky', 'North_Dakota'].includes(city));
}

export function priceLabel(offer: { eur: number; usd: number }, dollars = buysInDollars()): string {
  return (dollars ? offer.usd : offer.eur).toLocaleString(locale(), {
    style: 'currency', currency: dollars ? 'USD' : 'EUR', currencyDisplay: 'narrowSymbol',
  });
}

/** /offers as sent, or null when it isn't the shape we show prices from. */
export function parseOffers(raw: unknown): Offers | null {
  const o = raw as Partial<Offers> | null;
  const price = (n: unknown) => typeof n === 'number' && n > 0;
  const ok = price(o?.credits?.credits) && price(o?.credits?.eur) && price(o?.credits?.usd)
    && price(o?.licence?.eur) && price(o?.licence?.usd);
  return ok ? (o as Offers) : null;
}
