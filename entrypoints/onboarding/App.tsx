// Onboarding (UI spec §6): six steps, full tab, progress as plain `2 of 6`.
// Hosted path = device-code flow (spec §8.1b, UI §6.2c); BYOK = key entry
// with a real one-token test round trip and the mandatory Gemini free-tier
// warning (§6.2b, suppressed for EEA/CH/UK per spec §7.7).
import { useEffect, useState } from 'react';
import { DEFAULT_WORKER_URL } from '../../src/shared/build';
import { send } from '../../src/shared/messages';
import { isEeaChUk } from '../../src/shared/crypto';
import { getSetting } from '../../src/memory/db';
import { detectLanguage, LANGS, LANGUAGE_NAMES, t, type Lang } from '../../src/i18n/core';
import { rich } from '../../src/i18n/rich';
import { usePrefs } from '../../src/ui/mount';
import { savePref } from '../../src/ui/prefs';

type Path = 'hosted' | 'byok' | null;

export function App() {
  const [step, setStep] = useState(1);
  const [path, setPath] = useState<Path>(null);

  return (
    <div style={{ maxWidth: 560, margin: '48px auto', padding: '0 24px' }}>
      <div className="page page--onboarding" style={{ margin: '0 auto' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div className="step-count mono">{t('onboarding.stepOf', { n: step, total: 6 })}</div>
          {step === 1 && <LanguagePicker />}
        </div>
        {step === 1 && <Welcome onNext={() => setStep(2)} />}
        {step === 2 && <ProviderChoice onPick={(p) => { setPath(p); setStep(3); }} />}
        {step === 3 && path === 'hosted' && <HostedSignIn onDone={() => setStep(4)} />}
        {step === 3 && path === 'byok' && <KeyEntry onDone={() => setStep(4)} />}
        {step === 4 && <PermissionExplainer onNext={() => setStep(5)} />}
        {step === 5 && <FirstSite onNext={() => setStep(6)} />}
        {step === 6 && <Handoff />}
      </div>
    </div>
  );
}

// Chrome's language until you pick another. Picking the detected one goes
// back to following Chrome; the page re-renders in the new language itself.
function LanguagePicker() {
  const { prefs, lang } = usePrefs();
  const detected = detectLanguage();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <label htmlFor="language" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.6 2.6 3.9 5.6 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.6-3.9-9S9.4 5.6 12 3Z" />
        </svg>
        {t('onboarding.language')}
      </label>
      <select
        id="language" className="input" style={{ height: 32, minWidth: 190, width: 'auto', fontSize: 13 }}
        value={prefs.language ?? lang}
        onChange={(e) => {
          const code = e.target.value as Lang;
          void savePref('language', code === detected ? null : code);
        }}
      >
        {LANGS.map((code) => <option key={code} value={code}>{LANGUAGE_NAMES[code]}</option>)}
      </select>
      {prefs.language == null && (
        <span className="mono meta" style={{ color: 'var(--ink-60)' }}>{t('onboarding.languageDetected')}</span>
      )}
    </div>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  return (
    <>
      <h1 className="h1" style={{ margin: '20px 0 18px' }}>{t('onboarding.welcome.title')}</h1>
      <p className="prose" style={{ color: 'var(--ink-60)', fontSize: 15, margin: '0 0 12px' }}>
        {t('onboarding.welcome.body')}
      </p>
      <p className="prose" style={{ color: 'var(--ink-60)', fontSize: 15, margin: '0 0 24px' }}>
        {t('onboarding.welcome.stops')}
      </p>
      <button className="btn btn--solid" style={{ padding: '0 22px' }} onClick={onNext}>{t('onboarding.welcome.start')}</button>
    </>
  );
}

function ProviderChoice({ onPick }: { onPick: (p: 'hosted' | 'byok') => void }) {
  return (
    <>
      <h2 className="h2" style={{ margin: '18px 0 20px' }}>{t('onboarding.provider.title')}</h2>
      <div style={{ border: '1px solid var(--ink-35)', borderRadius: 'var(--r-card)', padding: 18, marginBottom: 16 }}>
        <div className="lead" style={{ marginBottom: 9 }}>{t('onboarding.provider.hosted')}</div>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 16px' }}>
          {t('onboarding.provider.hostedBody')}
        </p>
        <button className="btn btn--solid" style={{ padding: '0 22px' }} onClick={() => onPick('hosted')}>{t('onboarding.continue')}</button>
      </div>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
        {rich('onboarding.provider.byok', {
          b: (chunk) => (
            <b style={{ color: 'var(--ink)', fontWeight: 500, cursor: 'pointer' }} onClick={() => onPick('byok')}>{chunk}</b>
          ),
        })}
      </p>
    </>
  );
}

// Hosted: device-code confirmation screen (UI §6.2c). The code is the hero;
// success advances without a button press — the poll resolving IS the confirmation.
function HostedSignIn({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  const [status, setStatus] = useState(() => t('onboarding.hosted.waiting'));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const workerUrl = await getSetting('backend.workerUrl', DEFAULT_WORKER_URL);
        if (!workerUrl) throw new Error('this build has no credits server (WXT_WORKER_URL)');
        const res = await fetch(`${workerUrl}/auth/device`, { method: 'POST' });
        if (!res.ok) throw new Error(`server returned ${res.status}`);
        const { device_code, user_code, verify_url, interval, expires_in } = await res.json();
        if (cancelled) return;
        setCode(user_code);
        window.open(verify_url, '_blank');

        const deadline = Date.now() + expires_in * 1000;
        while (!cancelled && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, Math.max(2, interval) * 1000));
          const tok = await fetch(`${workerUrl}/auth/device/token`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ device_code }),
          });
          if (tok.status === 428) continue; // pending
          if (!tok.ok) throw new Error(`sign-in failed (${tok.status})`);
          const body = await tok.json();
          const { storeTokenPair, refreshEntitlementSnapshot } = await import('../../src/llm/entitlement');
          await storeTokenPair(body);
          await refreshEntitlementSnapshot().catch(() => {});
          const { setLlmMode } = await import('../../src/llm/resolve');
          await setLlmMode('hosted');
          setStatus(t('onboarding.hosted.signedIn'));
          if (!cancelled) onDone();
          return;
        }
        if (!cancelled) setError(t('onboarding.hosted.expired'));
      } catch (err) {
        if (!cancelled) setError(t('onboarding.hosted.unreachable', { error: err instanceof Error ? err.message : String(err) }));
      }
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <>
      <h2 className="h2" style={{ margin: '18px 0 20px' }}>{t('onboarding.hosted.title')}</h2>
      {error ? (
        <>
          <div className="alert" style={{ marginBottom: 16 }}>{error}</div>
          <button className="btn btn--solid" onClick={() => location.reload()}>{t('onboarding.hosted.newCode')}</button>
        </>
      ) : (
        <>
          <p className="prose" style={{ color: 'var(--ink-60)', fontSize: 15, margin: '0 0 20px' }}>
            {t('onboarding.hosted.tabOpened')}
          </p>
          <div className="mono" style={{ fontSize: 22, letterSpacing: 2, marginBottom: 16, userSelect: 'all' }}>
            {code ?? '········'}
          </div>
          <div className="mono meta" style={{ marginBottom: 20 }}>{status}</div>
          <button className="btn btn--ghost" onClick={() => window.open('https://example.com/verify', '_blank')}>{t('onboarding.hosted.openAgain')}</button>
        </>
      )}
    </>
  );
}

// BYOK: Test does a real one-token round trip; never accept an unverified key.
// Gemini selection adds the mandatory billing-enabled confirmation (§6.2b).
function KeyEntry({ onDone }: { onDone: () => void }) {
  const [provider, setProvider] = useState<'openai' | 'gemini'>('openai');
  const [key, setKey] = useState('');
  const [billingConfirmed, setBillingConfirmed] = useState(false);
  const [warned, setWarned] = useState(false);
  const [testing, setTesting] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const eea = isEeaChUk();

  const needsGeminiConfirm = provider === 'gemini' && !eea;

  const test = async () => {
    setTesting(true);
    setError(null);
    try {
      await send({ type: 'keys:add', provider, key, billingEnabledConfirmed: billingConfirmed });
      setVerified(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTesting(false);
    }
  };

  const cont = () => {
    if (needsGeminiConfirm && !billingConfirmed && !warned) {
      setWarned(true); // re-surface the warning; the button never disables (§11)
      return;
    }
    onDone();
  };

  return (
    <>
      <h2 className="h2" style={{ margin: '18px 0 20px' }}>{t('onboarding.key.title')}</h2>
      <div className="setting-row" style={{ borderTop: 'none' }}>
        <span>{t('onboarding.key.provider')}</span>
        <select className="input" style={{ width: 180 }} value={provider} onChange={(e) => setProvider(e.target.value as 'openai' | 'gemini')} aria-label={t('onboarding.key.provider')}>
          <option value="openai">OpenAI</option>
          <option value="gemini">Google Gemini</option>
        </select>
      </div>
      <div style={{ display: 'flex', gap: 8, margin: '12px 0 16px' }}>
        <input className="input" type="password" aria-label={t('onboarding.key.keyAria')} value={key} onChange={(e) => { setKey(e.target.value); setVerified(false); }} placeholder="sk-…" />
        <button className="btn btn--outline" style={{ flex: 'none' }} disabled={testing || key.length < 8} onClick={() => void test()}>
          {testing ? t('onboarding.key.testing') : verified ? t('onboarding.key.works') : t('onboarding.key.test')}
        </button>
      </div>
      {needsGeminiConfirm && (
        <>
          <label style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginBottom: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={billingConfirmed} onChange={(e) => setBillingConfirmed(e.target.checked)} style={{ marginTop: 3 }} />
            <span>{t('onboarding.key.billingConfirm')}</span>
          </label>
          {(warned || !billingConfirmed) && (
            <div className="alert" style={{ marginBottom: 20 }}>
              <div className="lead" style={{ fontSize: 13, marginBottom: 6 }}>{t('onboarding.key.geminiTitle')}</div>
              <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
                {t('onboarding.key.geminiBody')}
              </p>
            </div>
          )}
        </>
      )}
      {error && <div className="alert" style={{ marginBottom: 16 }}>{error}</div>}
      <div style={{ background: 'var(--wash)', borderRadius: 'var(--r-ctrl)', padding: '12px 13px', marginBottom: 20 }}>
        <div className="lead" style={{ fontSize: 13, marginBottom: 6 }}>{t('onboarding.key.storedTitle')}</div>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0, fontSize: 13 }}>
          {t('onboarding.key.storedBody')}
        </p>
      </div>
      <button className="btn btn--solid" style={{ padding: '0 22px' }} onClick={cont}>{t('onboarding.continue')}</button>
      <button className="btn btn--ghost" style={{ marginLeft: 8 }} onClick={onDone}>{t('onboarding.skip')}</button>
    </>
  );
}

function PermissionExplainer({ onNext }: { onNext: () => void }) {
  return (
    <>
      <h2 className="h2" style={{ margin: '18px 0 24px' }}>{t('onboarding.permissions.title')}</h2>
      <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, marginBottom: 22 }}>
        <div className="lead" style={{ marginBottom: 8 }}>{t('onboarding.permissions.siteAccess')}</div>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
          {t('onboarding.permissions.siteAccessBody')}
        </p>
      </div>
      <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14, marginBottom: 24 }}>
        <div className="lead" style={{ marginBottom: 12 }}>{t('onboarding.permissions.banner')}</div>
        <div style={{ background: 'var(--wash)', border: '1px solid var(--rule)', borderRadius: 'var(--r-ctrl)', padding: '9px 12px', display: 'flex', alignItems: 'center', gap: 9, marginBottom: 13 }}>
          <span aria-hidden>ℹ</span>
          <span style={{ flex: 1 }}>{t('onboarding.permissions.bannerText', { name: 'Browser Agent' })}</span>
          <span className="muted">{t('onboarding.permissions.bannerCancel')}</span>
        </div>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
          {t('onboarding.permissions.bannerBody')}
        </p>
      </div>
      <button className="btn btn--solid" style={{ padding: '0 20px' }} onClick={onNext}>{t('onboarding.permissions.ok')}</button>
    </>
  );
}

function FirstSite({ onNext }: { onNext: () => void }) {
  const [site, setSite] = useState('');
  const [currentOrigin, setCurrentOrigin] = useState<string | null>(null);
  const [useCurrent, setUseCurrent] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
      const url = tabs[0]?.url;
      if (url && /^https?:/.test(url)) setCurrentOrigin(new URL(url).origin);
    });
  }, []);

  const grant = async () => {
    const raw = useCurrent && currentOrigin ? currentOrigin : site;
    let origin: string;
    try {
      origin = new URL(raw.startsWith('http') ? raw : `https://${raw}`).origin;
    } catch {
      setError(t('onboarding.site.badUrl'));
      return;
    }
    const pattern = `${origin}/*`;
    const r = await send<{ granted: boolean }>({ type: 'permissions:request', origin: pattern });
    if (r.granted) onNext();
    else setError(t('onboarding.site.refused'));
  };

  return (
    <>
      <h2 className="h2" style={{ margin: '18px 0 18px' }}>{t('onboarding.site.title')}</h2>
      <input className="input" placeholder="https://" style={{ marginBottom: 12 }} aria-label={t('onboarding.site.urlAria')}
             value={site} onChange={(e) => { setSite(e.target.value); setUseCurrent(false); }} />
      {currentOrigin && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 20, cursor: 'pointer' }}>
          <input type="radio" name="site" checked={useCurrent} onChange={() => setUseCurrent(true)} />
          <span className="mono" style={{ fontSize: 12 }}>{currentOrigin.replace(/^https?:\/\//, '')}</span>
          <span className="meta">{t('onboarding.site.thisTab')}</span>
        </label>
      )}
      {error && <div className="alert" style={{ marginBottom: 14 }}>{error}</div>}
      <button className="btn btn--solid" style={{ padding: '0 20px' }} onClick={() => void grant()}>{t('onboarding.site.grant')}</button>
      <button className="btn btn--ghost" style={{ marginLeft: 8 }} onClick={onNext}>{t('onboarding.skip')}</button>
    </>
  );
}

function Handoff() {
  return (
    <>
      <h2 className="h2" style={{ margin: '18px 0 18px' }}>{t('onboarding.ready.title')}</h2>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 12px' }}>
        {t('onboarding.ready.body')}
      </p>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 24px' }}>
        {t('onboarding.ready.tip')}
      </p>
      <button
        className="btn btn--solid" style={{ padding: '0 20px' }}
        onClick={() => {
          void chrome.tabs.create({ url: chrome.runtime.getURL('tasks.html') + '#compose' });
          window.close();
        }}
      >{t('onboarding.ready.create')}</button>
    </>
  );
}
