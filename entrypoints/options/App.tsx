// Options tab — nav + content capped 720px (UI §10). Eight sections mapping
// 1:1 to general spec §11, content inventories per UI §10.1.
// "Your data" is the flagship screen.
import { useEffect, useState } from 'react';
import { DEFAULT_LLM_MODE, DEFAULT_WORKER_URL, effectiveMode } from '../../src/shared/build';
import {
  db, useLiveQuery, useMeter, useBilling, useFreshBalance,
  creditHeadline, creditSubline, type Billing,
} from '../../src/ui/shared';
import { Buy, OwnKeySignIn, SignIn } from '../../src/ui/Purchase';
import { SiteLinks } from '../../src/ui/SiteLinks';
import { KeyTip } from '../../src/ui/KeyTip';
import { WhatIsSent } from '../../src/ui/WhatIsSent';
import { BillingCheck } from '../../src/ui/BillingCheck';
import { watchRun } from '../../src/ui/panel';
import { send } from '../../src/shared/messages';
import { costLabel, creditsLabel, formatUsdFixed, outcomeLabel } from '../../src/shared/run-stats';
import { approvedOrigins } from '../../src/shared/origins';
import {
  DEFAULT_GUARDRAILS, conversationLimit, picturesOn,
  type GuardrailDefaults, type KeyRecord, type ProviderId, type Run,
} from '../../src/shared/types';
import { getSetting, setSetting } from '../../src/memory/db';
import { formatTokens } from '../../src/collect/limit';
import { chooseKey, setLlmMode, type LlmMode } from '../../src/llm/resolve';
import { getModelChoice, modelConfig, setModelChoice, type ModelChoice } from '../../src/llm/models';
import { isProviderId, keyInUse, knownModel, PROVIDER_IDS, PROVIDERS, type ModelPrice } from '../../src/llm/providers';
import { providerCatalog, type Catalog } from '../../src/llm/catalog';
import { formatNumber, locale, t, tn, type Key } from '../../src/i18n/core';
import { rich } from '../../src/i18n/rich';
import { Appearance } from './Appearance';

// Ids are the URL hash (other pages deep-link to them); labels are translated.
const SECTIONS = [
  { id: 'runs', label: 'options.nav.runs' },
  { id: 'guardrails', label: 'options.nav.guardrails' },
  { id: 'sites', label: 'options.nav.sites' },
  { id: 'keys', label: 'options.nav.keys' },
  { id: 'models', label: 'options.nav.models' },
  { id: 'appearance', label: 'prefs.nav' },
  { id: 'your-data', label: 'options.nav.yourData' },
  { id: 'spending', label: 'options.nav.spending' },
  { id: 'account', label: 'options.nav.account' },
] as const satisfies ReadonlyArray<{ id: string; label: Key }>;
type Section = (typeof SECTIONS)[number]['id'];

export function App() {
  useFreshBalance();
  // Hash is `#section` or `#runs:<runId>` — the panel's "View full log" deep
  // links straight to the ledger of the run you were watching.
  const [rawHash] = useState(() => location.hash.replace('#', ''));
  const [hashSection, deepLinkRunId] = rawHash.split(':');
  const [section, setSection] = useState<Section>(() => {
    const found = SECTIONS.find((s) => s.id === hashSection);
    return found?.id ?? 'your-data';
  });
  // On credits we choose the model and the user never pays its price, so the
  // tab is only there for a user's own key.
  const { mode } = useBilling();
  const sections = SECTIONS.filter((s) => s.id !== 'models' || mode !== 'hosted');
  const active = sections.some((s) => s.id === section) ? section : 'your-data';
  const open = (id: Section) => { setSection(id); history.replaceState(null, '', `#${id}`); };

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '32px 24px' }}>
      {/* The two full-tab surfaces only navigated one way, which is part of
          why Settings read as a dead end. */}
      <a
        href={chrome.runtime.getURL('tasks.html')}
        style={{ color: 'var(--ink-60)', textDecoration: 'none', display: 'inline-block', marginBottom: 18 }}
      >{t('options.back')}</a>
      <div className="options">
        <div className="nav">
          {sections.map((s) => (
            <div
              key={s.id}
              className={`nav__item${s.id === active ? ' nav__item--active' : ''}`}
              onClick={() => open(s.id)}
            >{t(s.label)}</div>
          ))}
        </div>
        <div className="options__content">
          {active === 'runs' && <Runs initialRunId={deepLinkRunId} />}
          {active === 'guardrails' && <Guardrails />}
          {active === 'sites' && <Sites />}
          {active === 'keys' && <Keys />}
          {active === 'models' && <Models onOpenKeys={() => open('keys')} />}
          {active === 'appearance' && <Appearance />}
          {active === 'your-data' && <YourData />}
          {active === 'spending' && <Spending />}
          {active === 'account' && <Account />}
        </div>
      </div>
    </div>
  );
}

// UI §10.1: every run, viewable. A row opens the run where it lives: an
// automation run on its automation's history page, a conversation in the side
// panel. Re-running lives in the Tasks tab.
function Runs({ initialRunId }: { initialRunId?: string }) {
  const runs = useLiveQuery(() => db.runs.toArray(), []);
  const tasks = useLiveQuery(() => db.tasks.toArray(), []);
  const [outcome, setOutcome] = useState<'all' | 'complete' | 'stopped' | 'paused'>('all');
  const hasTask = (taskId: string) => tasks?.some((t) => t.id === taskId) ?? false;

  // Old deep links (#runs:<id>, from before run history pages) still land on
  // the run they named.
  useEffect(() => {
    const r = initialRunId ? runs?.find((x) => x.id === initialRunId) : undefined;
    if (r && r.kind !== 'general' && hasTask(r.taskId)) location.replace(runHref(r));
  }, [initialRunId, runs, tasks]);

  const shown = (runs ?? [])
    .filter((r) => outcome === 'all'
      || (outcome === 'complete' && r.state === 'complete')
      || (outcome === 'stopped' && r.state.startsWith('stopped:'))
      || (outcome === 'paused' && r.state.startsWith('paused:')))
    .sort((a, b) => b.startedAt - a.startedAt);

  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.runs')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 14px' }}>
        {t('options.runs.intro')}
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        {(['all', 'complete', 'stopped', 'paused'] as const).map((o) => (
          <button
            key={o}
            className={`btn ${outcome === o ? 'btn--outline' : 'btn--ghost'}`}
            onClick={() => setOutcome(o)}
          >{t(`options.runs.filter.${o}`)}</button>
        ))}
      </div>
      {shown.length === 0 && (
        <p className="prose" style={{ color: 'var(--ink-60)' }}>
          {(runs ?? []).length === 0 ? t('options.runs.empty') : t('options.runs.noMatch')}
        </p>
      )}
      {shown.map((r) => {
        const general = r.kind === 'general';
        const orphan = !general && !hasTask(r.taskId);
        const cells = (
          <>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {general && <span className="mono meta" style={{ marginRight: 8 }}>{t('options.runs.general')}</span>}
              {orphan ? t('options.runs.deleted', { title: r.taskTitle }) : r.taskTitle}
            </span>
            <span className="mono meta">{shortDate(r.startedAt)}</span>
            <span className="mono meta">{tn('count.steps', r.stepCount)}</span>
            <span className="mono meta">{costLabel(r)}</span>
            <span className="mono meta" style={{ minWidth: 120, textAlign: 'right' }}>{outcomeLabel(r)}</span>
          </>
        );
        if (orphan) return <div key={r.id} className="setting-row" style={{ gap: 12 }}>{cells}</div>;
        return general ? (
          <button
            key={r.id}
            className="setting-row"
            style={{ gap: 12, width: '100%', background: 'none', border: 0, borderBottom: '1px solid var(--rule)', font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}
            onClick={() => void watchRun(r.id)}
          >{cells}</button>
        ) : (
          <a key={r.id} className="setting-row" href={runHref(r)} style={{ gap: 12, color: 'inherit', textDecoration: 'none' }}>{cells}</a>
        );
      })}
    </>
  );
}

// A calendar date in the page's language ("26/12/2026" in English).
function shortDate(ts: number): string {
  return new Date(ts).toLocaleDateString(locale());
}

function runHref(r: Run): string {
  return chrome.runtime.getURL('tasks.html') + `#automation/${r.taskId}/run/${r.id}`;
}

function Guardrails() {
  const [g, setG] = useState<GuardrailDefaults | null>(null);
  useEffect(() => { void getSetting('guardrails', DEFAULT_GUARDRAILS).then(setG); }, []);
  if (!g) return null;
  const update = async (patch: Partial<GuardrailDefaults>) => {
    const next = { ...g, ...patch };
    setG(next);
    await setSetting('guardrails', next);
  };
  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.guardrails')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px' }}>{t('options.guardrails.intro')}</p>
      <Row label={t('options.guardrails.readOnly')} on={() => void update({ readOnly: !g.readOnly })} onState={g.readOnly} />
      <div className="setting-row">
        <span>{t('options.guardrails.maxSteps')}</span>
        <span className="stepper">
          <input
            className="mono" aria-label={t('options.guardrails.maxSteps')} type="number" min={1} max={200}
            value={g.maxSteps}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n >= 1 && n <= 200) void update({ maxSteps: n });
            }}
          />
        </span>
      </div>
      {/* "New tabs" and "Enter iframes" come back once the agent enforces them. */}
      <Row label={t('options.guardrails.offOrigin')} on={() => void update({ allowOffOrigin: !g.allowOffOrigin })} onState={g.allowOffOrigin} />
      <Row
        label={t('options.guardrails.pictures')} note={t('options.guardrails.picturesNote')}
        on={() => void update({ pictures: !picturesOn(g) })} onState={picturesOn(g)}
      />
      <ConversationLimit value={conversationLimit(g)} onChange={(n) => void update({ conversationTokenLimit: n })} />
    </>
  );
}

// Every token a conversation sends and receives counts, cached ones too.
const LIMITS = [100_000, 250_000, 500_000, 1_000_000, 2_000_000];

function ConversationLimit({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const options = LIMITS.includes(value) ? LIMITS : [...LIMITS, value].sort((a, b) => a - b);
  return (
    <div className="setting-row" style={{ alignItems: 'flex-start' }}>
      <label htmlFor="conversation-limit" style={{ paddingTop: 6 }}>
        {t('options.guardrails.limit')}
        <span className="meta" style={{ display: 'block', color: 'var(--ink-60)', maxWidth: '44ch' }}>
          {t('options.guardrails.limitNote')}
        </span>
      </label>
      <select
        id="conversation-limit"
        className="input mono"
        style={{ height: 30, fontSize: 12, width: 'auto', flex: 'none' }}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      >
        {options.map((n) => <option key={n} value={n}>{t('count.tokens', { n: formatTokens(n) })}</option>)}
      </select>
    </div>
  );
}

function Row({ label, note, on, onState }: { label: string; note?: string; on: () => void; onState: boolean }) {
  const value = onState ? t('options.on') : t('options.off');
  return (
    <div className="setting-row" style={note ? { alignItems: 'flex-start' } : undefined}>
      <span>
        {label}
        {note && <span className="meta" style={{ display: 'block', color: 'var(--ink-60)', maxWidth: '44ch' }}>{note}</span>}
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 'none' }}>
        <span className="mono meta">{value}</span>
        <button className={`toggle${onState ? ' toggle--on' : ''}`} style={{ border: 'none' }} onClick={on} aria-label={t('options.toggleAria', { label, value })}>
          <span className="toggle__knob" />
        </button>
      </span>
    </div>
  );
}

// Sites must mirror chrome.permissions live — re-read on focus (UI §10.1).
function Sites() {
  const { mode } = useBilling();
  const [all, setAll] = useState<string[]>([]);
  const [worker, setWorker] = useState<string | undefined>();
  const refresh = () => {
    void chrome.permissions.getAll().then((p) => setAll(p.origins ?? []));
    void getSetting<string>('backend.workerUrl', DEFAULT_WORKER_URL).then(setWorker);
  };
  // Model-provider access is how your own key reaches the API, not a site the
  // agent works on — it's managed in Keys, and General doesn't count it.
  const origins = all.filter((p) => approvedOrigins([p], worker).length > 0);
  const providers = all.filter((p) => !origins.includes(p));
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.sites')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px' }}>
        {t('options.sites.intro')}
      </p>
      {origins.length === 0 && <p className="prose" style={{ color: 'var(--ink-60)' }}>{t('options.sites.empty')}</p>}
      {origins.map((o) => (
        <div key={o} className="setting-row">
          <span className="mono" style={{ fontSize: 12 }}>{o.replace(/^https?:\/\//, '').replace(/\/$/, '')}</span>
          <button className="btn btn--danger" onClick={() => void send({ type: 'permissions:revoke', origin: o }).then(refresh)}>{t('options.sites.revoke')}</button>
        </div>
      ))}
      {/* On credits this would name a provider the agent doesn't use. */}
      {providers.length > 0 && mode !== 'hosted' && (
        <p className="meta" style={{ color: 'var(--ink-60)', marginTop: 14 }}>
          {t('options.sites.providers', { list: providers.map((p) => p.replace(/^https?:\/\//, '').replace(/\/\*?$/, '')).join(', ') })}
        </p>
      )}
    </>
  );
}

// The key the agent uses, live: the chosen one, or else the newest.
function useKeys(): { keys: KeyRecord[]; inUse?: KeyRecord } | undefined {
  return useLiveQuery(async () => {
    const keys = await db.keys.toArray();
    return { keys, inUse: keyInUse(keys, await getSetting<string | null>('llm.keyId', null)) };
  }, []);
}

function Keys() {
  const saved = useKeys();
  const { loaded, mode, signedIn } = useBilling();
  if (!loaded || !saved) return null;
  const { keys, inUse } = saved;
  const modeRow = (
    <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 18 }}>
      {t('options.keys.mode')} <ModeSwitcher />
    </p>
  );
  // On credits the agent uses none of the user's keys, and nothing here names
  // a provider (PROJECT.md rule 13).
  if (mode === 'hosted') {
    return (
      <>
        <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.keys')}</h3>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0, maxWidth: '58ch' }}>
          {t('options.keys.creditsIntro')}
        </p>
        <WhatIsSent mode="credits" style={{ margin: '10px 0 0' }} />
        {keys.length > 0 && (
          <p className="prose" style={{ color: 'var(--ink-60)', margin: '10px 0 0', maxWidth: '58ch' }}>
            {tn('options.keys.unused', keys.length)}
          </p>
        )}
        {modeRow}
      </>
    );
  }
  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.keys')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px' }}>
        {t('options.keys.intro')}
      </p>
      {keys.map((k) => <KeyRow key={k.id} rec={k} inUse={k.id === inUse?.id} several={keys.length > 1} />)}
      <AddKey />
      {modeRow}
      {mode === 'byok' && !signedIn && (
        <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 16, marginTop: 18, maxWidth: '58ch' }}>
          <OwnKeySignIn />
        </div>
      )}
    </>
  );
}

function KeyRow({ rec, inUse, several }: { rec: KeyRecord; inUse: boolean; several: boolean }) {
  const [state, setState] = useState<'idle' | 'testing' | 'ok'>('idle');
  const [error, setError] = useState<string | null>(null);

  const test = () => {
    setState('testing');
    setError(null);
    void send({ type: 'keys:test', keyId: rec.id })
      .then(() => setState('ok'))
      .catch((err) => {
        setState('idle');
        setError(err instanceof Error ? err.message : String(err));
      });
  };

  return (
    <>
      <div className="setting-row" style={{ gap: 10 }}>
        <span style={{ flex: 1 }}>{providerName(rec.provider)}</span>
        <span className="mono meta">{rec.label}</span>
        <span className="mono meta">
          {rec.lastVerifiedAt ? t('options.keys.verified', { date: shortDate(rec.lastVerifiedAt) }) : t('options.keys.unverified')}
        </span>
        {several && (inUse
          ? <span className="mono meta" style={{ color: 'var(--ink)' }}>{t('options.keys.inUse')}</span>
          : <button className="btn btn--ghost" onClick={() => void chooseKey(rec.id)}>{t('options.keys.use')}</button>)}
        <button className="btn btn--outline" onClick={test}>
          {state === 'testing' ? t('options.keys.testing') : state === 'ok' ? t('options.keys.works') : t('options.keys.test')}
        </button>
        <button
          className="btn btn--danger"
          onClick={() => void send({ type: 'keys:delete', keyId: rec.id }).catch(() => db.keys.delete(rec.id))}
        >{t('options.keys.delete')}</button>
      </div>
      {error && <div className="alert" style={{ marginBottom: 14 }}>{error}</div>}
    </>
  );
}

function providerName(id: string): string {
  return isProviderId(id) ? PROVIDERS[id].name : id;
}

// Adding a key requests the provider's host permission inside the keys:add
// route, and that grant only sees this click's gesture while nothing has
// awaited yet — so send() is the first statement here, and the result is
// handled with .then rather than await to keep it that way.
function AddKey() {
  const [provider, setProvider] = useState<ProviderId>(PROVIDER_IDS[0]!);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Google: the user says billing is on for the key's project (BillingCheck).
  const [billingOn, setBillingOn] = useState(false);
  const spec = PROVIDERS[provider];
  const needsBilling = spec.billingConfirm === true && !billingOn;

  const add = () => {
    setBusy(true);
    setError(null);
    void send({ type: 'keys:add', provider, key, ...(spec.billingConfirm ? { billingEnabledConfirmed: billingOn } : {}) })
      .then(() => { setKey(''); setBillingOn(false); })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };

  return (
    <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 16 }}>
      <div className="lead" style={{ fontSize: 13, marginBottom: 9 }}>{t('options.keys.addTitle')}</div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <select
          className="input" style={{ width: 150, flex: 'none' }} aria-label={t('options.keys.provider')}
          value={provider} onChange={(e) => { setProvider(e.target.value as ProviderId); setError(null); setBillingOn(false); }}
        >
          {PROVIDER_IDS.map((id) => <option key={id} value={id}>{PROVIDERS[id].name}</option>)}
        </select>
        <input
          className="input" type="password" autoComplete="off" spellCheck={false}
          aria-label={t('options.keys.keyAria', { provider: spec.name })} placeholder={spec.keyPlaceholder}
          value={key} onChange={(e) => { setKey(e.target.value); setError(null); }}
        />
        <button className="btn btn--outline" style={{ flex: 'none' }} disabled={busy || needsBilling || key.trim().length < 8} onClick={add}>
          {busy ? t('options.keys.verifying') : t('options.keys.add')}
        </button>
      </div>
      {spec.billingConfirm && <BillingCheck checked={billingOn} onChange={setBillingOn} style={{ marginBottom: 10 }} />}
      <p className="prose" style={{ color: 'var(--ink-60)', margin: 0, fontSize: 13, maxWidth: '58ch' }}>
        {t('options.keys.addNote')}
      </p>
      <KeyTip spec={spec} style={{ marginTop: 8 }} />
      <WhatIsSent mode="ownKey" style={{ margin: '8px 0 0' }} />
      <SiteLinks pages={['privacy']} />
      {error && <div className="alert" style={{ marginTop: 12 }}>{error}</div>}
    </div>
  );
}

function ModeSwitcher() {
  const mode = useLiveQuery(async () => effectiveMode(await getSetting<string | null>('llm.mode', null)), []);
  return (
    <select
      className="input" style={{ width: 220, display: 'inline-block' }}
      value={mode ?? DEFAULT_LLM_MODE}
      onChange={(e) => void setLlmMode(e.target.value as LlmMode)}
      aria-label={t('options.keys.modeAria')}
    >
      {import.meta.env.DEV && <option value="mock">{t('options.keys.modeMock')}</option>}
      <option value="byok">{t('options.keys.modeByok')}</option>
      <option value="hosted">{t('options.keys.modeHosted')}</option>
    </select>
  );
}

// The model of the provider whose key is in use: one choice per provider.
function Models({ onOpenKeys }: { onOpenKeys: () => void }) {
  const { mode } = useBilling();
  const saved = useKeys();
  // Dev builds can run the mock without a key; they show OpenAI's choice.
  const provider: ProviderId = saved?.inUse?.provider ?? 'openai';
  const [choice, setChoice] = useState<{ provider: ProviderId; value: ModelChoice } | null>(null);
  useEffect(() => {
    let live = true;
    void getModelChoice(provider).then((value) => { if (live) setChoice({ provider, value }); });
    return () => { live = false; };
  }, [provider]);
  // The provider's public model list, when it has one: read only on the
  // user's own key, never on credits.
  const [catalog, setCatalog] = useState<{ provider: ProviderId; list: Catalog | null } | null>(null);
  useEffect(() => {
    if (mode !== 'byok' || !PROVIDERS[provider].catalog) return;
    let live = true;
    void providerCatalog(PROVIDERS[provider]).then((list) => { if (live) setCatalog({ provider, list }); });
    return () => { live = false; };
  }, [provider, mode]);
  if (!saved || choice?.provider !== provider) return null;
  if (mode === 'byok' && !saved.inUse) {
    return (
      <>
        <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.models')}</h3>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0, maxWidth: '58ch' }}>
          {rich('options.models.needsKey', {
            link: (chunk) => (
              <a href="#keys" style={{ color: 'var(--ink)' }} onClick={(e) => { e.preventDefault(); onOpenKeys(); }}>{chunk}</a>
            ),
          })}
        </p>
      </>
    );
  }
  const spec = PROVIDERS[provider];
  const value = choice.value;
  const m = modelConfig(provider, value);
  const fixedEffort = knownModel(provider, value.model)?.noEffort === true;
  const list = catalog?.provider === provider ? catalog.list : null;
  const listed = list?.get(value.model.trim());
  // Today's prices from the provider's list, else the table's.
  const prices: ModelPrice | undefined = listed?.price ?? (m.unpriced ? undefined : m);
  const offers = [
    ...spec.suggested,
    ...(list ? [...list].filter(([id, x]) => x.pictures && !spec.suggested.includes(id)).map(([id]) => id).sort() : []),
  ];
  const update = (patch: Partial<ModelChoice>) => {
    const next = { ...value, ...patch };
    setChoice({ provider, value: next });
    void setModelChoice(provider, next);
  };
  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.models')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px', maxWidth: '58ch' }}>
        {t('options.models.intro')}
      </p>
      <div className="setting-row"><span>{t('options.models.provider')}</span><span>{spec.name}</span></div>
      <div className="setting-row">
        <span>{t('options.models.model')}</span>
        <input
          className="input mono" style={{ width: 260, fontSize: 12 }} aria-label={t('options.models.modelAria')}
          list="model-suggestions" spellCheck={false}
          value={value.model} onChange={(e) => update({ model: e.target.value })}
        />
        <datalist id="model-suggestions">
          {offers.map((id) => <option key={id} value={id} />)}
        </datalist>
      </div>
      {list && value.model.trim() && !listed && (
        <div className="alert" style={{ margin: '10px 0' }}>{t('options.models.notOffered', { provider: spec.name })}</div>
      )}
      {listed && !listed.pictures && (
        <div className="alert" style={{ margin: '10px 0' }}>{t('options.models.noPictures')}</div>
      )}
      <div className="setting-row">
        <span>{t('options.models.effort')}</span>
        <select
          className="input" style={{ width: 130 }} aria-label={t('options.models.effort')}
          value={m.reasoningEffort} disabled={fixedEffort}
          onChange={(e) => update({ reasoningEffort: e.target.value as ModelChoice['reasoningEffort'] })}
        >
          <option value="low">{t('options.models.effortLow')}</option>
          <option value="medium">{t('options.models.effortMedium')}</option>
          <option value="high">{t('options.models.effortHigh')}</option>
          <option value="off">{t('options.models.effortOff')}</option>
        </select>
      </div>
      {prices ? (
        <>
          <div className="setting-row"><span>{t('options.models.input')}</span><span className="mono meta">{formatUsdFixed(prices.inputPer1M)}</span></div>
          <div className="setting-row"><span>{t('options.models.cachedInput')}</span><span className="mono meta">{formatUsdFixed(prices.cachedInputPer1M)}</span></div>
          <div className="setting-row"><span>{t('options.models.output')}</span><span className="mono meta">{formatUsdFixed(prices.outputPer1M)}</span></div>
        </>
      ) : (
        <div className="setting-row"><span>{t('options.models.prices')}</span><span className="mono meta">{t('options.models.unpriced')}</span></div>
      )}
      {spec.reportsCost ? (
        <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 14, maxWidth: '58ch' }}>{t('options.models.reportedNote', { provider: spec.name })}</p>
      ) : !prices && (
        <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 14, maxWidth: '58ch' }}>{t('options.models.unpricedNote')}</p>
      )}
      <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 14, maxWidth: '58ch' }}>
        {rich('options.models.costNote', { m: (chunk) => <span className="mono" style={{ fontSize: 12 }}>{chunk}</span> })}
      </p>
    </>
  );
}

// Your data — the flagship screen (UI §10). Per-site counts, per-site delete,
// full export, delete-all, and an explicit statement of what is never stored.
function YourData() {
  const memory = useLiveQuery(() => db.pageMemory.toArray(), []);
  const bySite = new Map<string, number>();
  for (const m of memory ?? []) bySite.set(m.origin, (bySite.get(m.origin) ?? 0) + 1);

  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.yourData')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px', maxWidth: '58ch' }}>
        {t('options.data.intro')}
      </p>
      <div className="mono meta" style={{ color: 'var(--ink-60)', paddingBottom: 12, borderBottom: '1px solid var(--rule)' }}>
        {tn('options.data.pages', (memory ?? []).length)} · {tn('options.data.sites', bySite.size)}
      </div>
      {[...bySite.entries()].map(([origin, count]) => (
        <div key={origin} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--rule)' }}>
          <span>{origin.replace(/^https?:\/\//, '')}</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span className="mono meta">{count}</span>
            <button className="btn btn--danger" onClick={() => void db.pageMemory.where('origin').equals(origin).delete()}>{t('options.data.forget')}</button>
          </span>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 9, margin: '18px 0 24px' }}>
        <button className="btn btn--outline" onClick={() => {
          void (async () => {
            const data = JSON.stringify(await db.pageMemory.toArray(), null, 2);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
            a.download = 'page-memory.json';
            a.click();
          })();
        }}>{t('options.data.export')}</button>
        <button className="btn btn--danger" onClick={() => {
          if (confirm(t('options.data.deleteAllConfirm'))) {
            void db.pageMemory.clear();
          }
        }}>{t('options.data.deleteAll')}</button>
      </div>
      <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 14 }}>
        <div className="lead" style={{ fontSize: 13, marginBottom: 8 }}>{t('options.data.neverStored')}</div>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0, maxWidth: '58ch' }}>
          {t('options.data.neverStoredBody')}
        </p>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '10px 0 0', maxWidth: '58ch' }}>
          {t('options.data.collectException')}
        </p>
      </div>
      {/* The usage-stats choice comes back when there are stats to send. */}
    </>
  );
}

// UI §5: credits users see credits; BYOK users see tokens and dollars, and get
// no bar because there is no cap to draw.
function Spending() {
  const meter = useMeter();
  const billing = useBilling();
  const { mode, signedIn } = billing;
  if (!billing.loaded) return null;

  if (mode === 'byok') {
    return (
      <>
        <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.spending')}</h3>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px' }}>{t('options.spending.byokIntro')}</p>
        <div className="setting-row"><span>{t('options.account.licence')}</span><span className="mono meta">{licenceText(billing)}</span></div>
        <div className="setting-row"><span>{t('options.spending.tokensThisMonth')}</span><span className="mono meta">{Math.round((meter?.byokTokens ?? 0) / 1000)}K</span></div>
        <div className="setting-row"><span>{t('options.spending.estimatedCost')}</span><span className="mono meta">{formatUsdFixed(meter?.byokCostUsd ?? 0)}</span></div>
        <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 14, maxWidth: '58ch' }}>
          {t('options.spending.byokNote')}
        </p>
        {(meter?.byokUnpricedTokens ?? 0) > 0 && (
          <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 10, maxWidth: '58ch' }}>
            {t('options.spending.unpricedNote', { tokens: formatNumber(Math.round((meter?.byokUnpricedTokens ?? 0) / 1000)) })}
          </p>
        )}
        {!billing.licence && (
          <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 18, marginTop: 18 }}>
            <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 14px', maxWidth: '58ch' }}>
              {t('options.spending.licenceNote')}
            </p>
            <Buy product="licence" />
          </div>
        )}
      </>
    );
  }

  if (mode === 'mock') {
    return (
      <>
        <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.spending')}</h3>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px', maxWidth: '58ch' }}>
          {t('options.spending.mockIntro')}
        </p>
      </>
    );
  }

  const estimate = creditSubline(billing, meter);
  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.spending')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px', maxWidth: '58ch' }}>{t('options.spending.hostedIntro')}</p>
      <div className="setting-row"><span>{t('options.spending.plan')}</span><span className="mono meta">{planText(billing)}</span></div>
      <div className="setting-row">
        <span>{t('options.spending.balance')}</span>
        <span className="mono meta">{signedIn ? creditHeadline(billing) : t('options.account.signedOut')}</span>
      </div>
      {signedIn && estimate && (
        <div className="setting-row">
          <span>{t('options.spending.estimate')}</span>
          <span className="mono meta">{estimate}</span>
        </div>
      )}
      <div style={{ marginTop: 18 }}><Buy product="credits" /></div>
    </>
  );
}

function Account() {
  const billing = useBilling();
  const { mode, signedIn } = billing;
  if (!billing.loaded) return null;
  return (
    <>
      <h3 className="h3" style={{ marginBottom: 10 }}>{t('options.nav.account')}</h3>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 18px' }}>{t('options.account.intro')}</p>
      <div className="setting-row"><span>{t('options.account.plan')}</span><span className="mono meta">{planText(billing)}</span></div>
      {mode === 'byok' && (
        <div className="setting-row"><span>{t('options.account.licence')}</span><span className="mono meta">{licenceText(billing)}</span></div>
      )}
      <div className="setting-row">
        <span>{t('options.account.signIn')}</span>
        <span className="mono meta">{t(signedIn ? 'options.account.signedIn' : 'options.account.signedOut')}</span>
      </div>
      {!signedIn && <div style={{ margin: '6px 0 12px' }}><SignIn ownKey={mode === 'byok'} /></div>}
      {signedIn && <SignOut />}
      {mode === 'byok' && (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '12px 0 0', maxWidth: '58ch' }}>
          {t('options.account.byokNote')}
        </p>
      )}
      <SiteLinks pages={['privacy', 'terms', 'refunds', 'support']} style={{ marginTop: 18 }} />
      <DeleteAccount {...billing} />
    </>
  );
}

// Only this computer forgets the account: everything else stays.
function SignOut() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const signOut = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await send({ type: 'account:signOut' });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };
  return (
    <div style={{ margin: '6px 0 12px' }}>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 10px', maxWidth: '58ch' }}>{t('options.account.signOutNote')}</p>
      {problem && <div className="alert" role="alert" style={{ marginBottom: 10, maxWidth: '58ch' }}>{problem}</div>}
      <button className="btn btn--outline" disabled={busy} onClick={() => void signOut()}>{t('options.account.signOut')}</button>
    </div>
  );
}

// Signed in, this deletes the account and everything here. Signed out we can't
// tell whose account it would be, so it clears this computer and says so.
function DeleteAccount({ signedIn, credits, licence }: Billing) {
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const remove = async () => {
    const question = signedIn
      ? [
          t('options.account.deleteConfirm'),
          ...(credits > 0 ? [t('options.account.loseCredits', { credits: creditsLabel(credits) })] : []),
          ...(licence ? [t('options.account.loseLicence')] : []),
        ].join('\n\n')
      : t('options.account.eraseConfirm');
    if (!confirm(question)) return;
    setDeleting(true);
    setProblem(null);
    try {
      await send({ type: signedIn ? 'account:delete' : 'data:erase' });
      location.replace(chrome.runtime.getURL(`onboarding.html?deleted=${signedIn ? 'account' : 'data'}`));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setDeleting(false);
    }
  };

  const body = { color: 'var(--ink-60)', margin: '0 0 14px', maxWidth: '58ch' };
  return (
    <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 18, marginTop: 18 }}>
      <div className="lead" style={{ fontSize: 13, marginBottom: 8 }}>{t('options.account.delete')}</div>
      <p className="prose" style={body}>{t(signedIn ? 'options.account.deleteBody' : 'options.account.eraseBody')}</p>
      {signedIn && <p className="prose" style={body}>{t('options.account.deleteLoss')}</p>}
      {problem && <div className="alert" role="alert" style={{ marginBottom: 14, maxWidth: '58ch' }}>{problem}</div>}
      <button className="btn btn--danger" disabled={deleting} onClick={() => void remove()}>
        {t(deleting ? 'options.account.deleting' : signedIn ? 'options.account.delete' : 'options.account.erase')}
      </button>
    </div>
  );
}

function planText({ mode, plan }: Billing): string {
  if (mode === 'byok') return t('options.account.planByok');
  if (mode === 'mock') return t('options.account.planMock');
  return t(plan === 'trial' ? 'options.account.planTrial' : 'options.account.planCredits');
}

function licenceText({ signedIn, licence, freeRun }: Billing): string {
  if (!signedIn) return t('options.account.signedOut');
  if (licence) return t('options.account.licenceActive');
  return t(freeRun ? 'options.account.licenceFreeRun' : 'options.account.licenceNone');
}
