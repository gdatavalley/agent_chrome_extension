// Signing in and buying, shared by the side panel, Settings and onboarding.
// Both happen in a browser tab (our sign-in page, Paddle's checkout); these
// open it and watch our server until it says the user is done there.
import { useEffect, useState } from 'react';
import { pollSignIn, refreshEntitlementSnapshot, startCheckout, startSignIn, type DeviceCode } from '../llm/entitlement';
import { PausedError } from '../llm/paused';
import { creditsLabel } from '../shared/run-stats';
import { priceLabel, type Product } from '../shared/offers';
import { formatNumber, t } from '../i18n/core';
import { useBilling, useOffers } from './shared';
import { SiteLinks } from './SiteLinks';
import { WhatAccountKeeps, WhatIsSent } from './WhatIsSent';

const PURCHASE_POLL_MS = 4000;
const PURCHASE_WAIT_MS = 30 * 60_000;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

// Device-code sign-in (UI §6.2c). The code is the hero; success needs no
// button press — the poll resolving IS the confirmation. With `auto` the tab
// opens straight away (onboarding, which has just said what is sent),
// otherwise on the button. With `ownKey` the account is only for the licence:
// no page goes through our servers.
export function SignIn({ auto = false, ownKey = false, onDone }: { auto?: boolean; ownKey?: boolean; onDone?: () => void }) {
  const [attempt, setAttempt] = useState(auto ? 1 : 0);
  const [device, setDevice] = useState<DeviceCode | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (attempt === 0) return;
    let cancelled = false;
    const over = (text: string) => { if (!cancelled) setProblem(text); };
    void (async () => {
      setProblem(null);
      setDevice(null);
      const code = await startSignIn();
      if (cancelled) return;
      setDevice(code);
      void chrome.tabs.create({ url: code.verify_url });
      const deadline = Date.now() + code.expires_in * 1000;
      while (!cancelled && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, Math.max(2, code.interval) * 1000));
        if (cancelled) return;
        const state = await pollSignIn(code.device_code);
        if (state === 'done') { onDone?.(); return; }
        if (state === 'expired') break;
      }
      over(t('onboarding.hosted.expired'));
    })().catch((err: unknown) => over(message(err)));
    return () => { cancelled = true; };
  }, [attempt]);

  if (attempt === 0) {
    return (
      <>
        {!ownKey && <WhatIsSent mode="credits" />}
        <WhatAccountKeeps />
        <button className="btn btn--solid" onClick={() => setAttempt(1)}>{t('ui.signIn.button')}</button>
        <SiteLinks pages={['terms', 'privacy']} style={{ marginTop: 10 }} />
      </>
    );
  }
  if (problem) {
    return (
      <>
        <div className="alert" style={{ marginBottom: 16 }}>{problem}</div>
        <button className="btn btn--solid" onClick={() => setAttempt(attempt + 1)}>{t('onboarding.hosted.newCode')}</button>
      </>
    );
  }
  return (
    <>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 16px' }}>{t('onboarding.hosted.tabOpened')}</p>
      <div className="mono" style={{ fontSize: 22, letterSpacing: 2, marginBottom: 12, userSelect: 'all' }}>
        {device?.user_code ?? '········'}
      </div>
      <div className="mono meta" role="status" style={{ marginBottom: 12 }}>{t('onboarding.hosted.waiting')}</div>
      {device && (
        <button className="btn btn--ghost" style={{ padding: 0 }} onClick={() => void chrome.tabs.create({ url: device.verify_url })}>
          {t('onboarding.hosted.openAgain')}
        </button>
      )}
    </>
  );
}

// The free run and the licence belong to an account, so someone on their own
// key signs in too: while setting up, in Settings › Keys, or at the first run.
export function OwnKeySignIn({ onDone }: { onDone?: () => void }) {
  return (
    <>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 16px' }}>{t('panel.signIn.ownKey')}</p>
      <SignIn ownKey onDone={onDone} />
    </>
  );
}

// "Buy 3,000 credits — €6.99". Paddle tells our server about a payment, not
// this page, so once the checkout is open this asks until the purchase shows.
export function Buy({ product, block }: { product: Product; block?: boolean }) {
  const { loaded, signedIn, credits, licence } = useBilling();
  const offers = useOffers();
  const [checkout, setCheckout] = useState<{ url: string; credits: number } | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const paid = checkout != null && (product === 'licence' ? licence : credits > checkout.credits);
  const waiting = checkout != null && !paid;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void refreshEntitlementSnapshot().catch(() => {}), PURCHASE_POLL_MS);
    const end = setTimeout(() => clearInterval(timer), PURCHASE_WAIT_MS);
    return () => { clearInterval(timer); clearTimeout(end); };
  }, [waiting]);

  if (!loaded) return null;
  if (!signedIn) {
    return (
      <>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 12px' }}>{t('ui.buy.signIn')}</p>
        <SignIn ownKey={product === 'licence'} />
      </>
    );
  }

  const buy = async () => {
    setOpening(true);
    setProblem(null);
    try {
      const url = await startCheckout(product);
      setCheckout({ url, credits });
      await chrome.tabs.create({ url });
    } catch (err) {
      // Signed out in the meantime: the sign-in above takes this one's place.
      if (!(err instanceof PausedError)) setProblem(message(err));
    } finally {
      setOpening(false);
    }
  };

  if (waiting) {
    return (
      <>
        <p className="prose" role="status" style={{ margin: '0 0 8px' }}>{t('ui.buy.waiting')}</p>
        <button className="btn btn--ghost" style={{ padding: 0 }} onClick={() => void chrome.tabs.create({ url: checkout.url })}>
          {t('ui.buy.openAgain')}
        </button>
      </>
    );
  }
  return (
    <>
      {paid && (
        <p className="prose" role="status" style={{ margin: '0 0 12px' }}>
          {product === 'licence' ? t('ui.buy.licensed') : t('ui.buy.paid', { credits: creditsLabel(credits) })}
        </p>
      )}
      {!(product === 'licence' && licence) && (
        <>
          <button className={`btn btn--solid${block ? ' btn--block' : ''}`} disabled={opening} onClick={() => void buy()}>
            {opening
              ? t('ui.buy.opening')
              : product === 'licence'
                ? t('ui.buy.licence', { price: priceLabel(offers.licence) })
                : t('ui.buy.credits', { credits: formatNumber(offers.credits.credits), price: priceLabel(offers.credits) })}
          </button>
          <div className="meta" style={{ color: 'var(--ink-60)', marginTop: 8 }}>{t('ui.buy.once')}</div>
          <SiteLinks pages={['terms', 'refunds']} style={{ marginTop: 6 }} />
        </>
      )}
      {problem && <div className="alert" style={{ marginTop: 12 }}>{problem}</div>}
    </>
  );
}
