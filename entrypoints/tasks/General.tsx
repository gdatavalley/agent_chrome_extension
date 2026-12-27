// General (approved canvas: the Tasks tab with General above Automations).
// One instruction box that starts a conversation with the agent — no step
// limit, every approved site — and the latest conversations under it.
// Conversations play out in the side panel; this is only where they start.
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_WORKER_URL } from '../../src/shared/build';
import { getSetting } from '../../src/memory/db';
import { send } from '../../src/shared/messages';
import { refusalFor } from '../../src/shared/concurrency';
import { approvedOrigins } from '../../src/shared/origins';
import { isKeyProblem, isLive } from '../../src/shared/run-stats';
import { openPanel, watchRun } from '../../src/ui/panel';
import { relTime } from '../../src/ui/shared';
import { collectInfoGeneral, InfoButton } from '../../src/ui/InfoButton';
import { t, tm, tn } from '../../src/i18n/core';
import { ThemeToggle } from '../../src/ui/ThemeToggle';
import type { Run } from '../../src/shared/types';

// Granted host permissions, minus model providers — the count the agent can
// actually use. Re-read on focus: a grant in Settings or the panel changes it.
export function useApprovedSites(): string[] {
  const [sites, setSites] = useState<string[]>([]);
  useEffect(() => {
    const refresh = async () => {
      const { origins = [] } = await chrome.permissions.getAll();
      const worker = await getSetting<string>('backend.workerUrl', DEFAULT_WORKER_URL);
      setSites(approvedOrigins(origins, worker));
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  return sites;
}

const RECENT = 3;

export function GeneralSection({ runs, status }: { runs: Run[]; status: string }) {
  const sites = useApprovedSites();
  const [draft, setDraft] = useState('');
  // Off by default: a conversation is you at the keyboard, and approvals stay
  // on regardless (gates are enforced in code, not by this toggle).
  const [readOnly, setReadOnly] = useState(false);
  // Collect data: what this conversation is asked for is saved into a table.
  const [collect, setCollect] = useState(false);
  const [info, setInfo] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const conversations = useMemo(
    () => runs
      .filter((r) => r.kind === 'general')
      .sort((a, b) => (b.lastActivityAt ?? b.startedAt) - (a.lastActivityAt ?? a.startedAt)),
    [runs],
  );
  const shown = showAll ? conversations : conversations.slice(0, RECENT);

  const start = async () => {
    const text = draft.trim();
    if (!text || starting) return;
    setNotice(null);
    const refusal = refusalFor([], runs);
    if (refusal) return setNotice(tm(refusal));
    setStarting(true);
    // The panel opens first: general:start awaits a tab, the debugger attach
    // and the offscreen handshake, which can outlast the click's activation.
    await openPanel();
    try {
      const out = await send<{ runId: string }>({ type: 'general:start', instruction: text, readOnly, collect });
      await send({ type: 'panel:watch', runId: out.runId });
      setDraft('');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  };

  return (
    <section aria-labelledby="h-general" style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 40 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <h2 id="h-general" className="h3">{t('tasks.general.title')}</h2>
        <span style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
          <span className="mono meta">{status}</span>
          <ThemeToggle />
          {/* The only in-product route to Settings when no run is live — the
              panel's identical ⚙ is unreachable until a run opens it. */}
          <a
            href={chrome.runtime.getURL('options.html')}
            target="_blank"
            rel="noreferrer"
            aria-label={t('tasks.general.settings')}
            title={t('tasks.general.settings')}
            style={{ color: 'var(--ink-60)', textDecoration: 'none', fontSize: 16, lineHeight: 1 }}
          >⚙</a>
        </span>
      </div>
      <p className="prose" style={{ margin: 0, color: 'var(--ink-60)' }}>
        {t('tasks.general.intro')}
      </p>

      <div style={{ border: '1px solid var(--rule)', borderRadius: 'var(--r-card)', padding: '12px 12px 10px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label htmlFor="instruction" className="sr-only">{t('tasks.general.instruction')}</label>
        <textarea
          id="instruction"
          rows={2}
          placeholder={t('tasks.general.placeholder')}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void start();
            }
          }}
          style={{
            width: '100%', boxSizing: 'border-box', background: 'transparent', border: 0, outline: 'none',
            color: 'var(--ink)', font: 'inherit', lineHeight: 1.6, resize: 'none', padding: 2,
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
            <a
              className="mono meta"
              href={chrome.runtime.getURL('options.html') + '#sites'}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--ink-60)' }}
            >
              {sites.length === 0
                ? t('tasks.general.noSites')
                : tn('tasks.general.sites', sites.length)}
            </a>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
              <button
                className={`toggle${readOnly ? ' toggle--on' : ''}`}
                aria-pressed={readOnly}
                aria-label={t('tasks.general.readOnly')}
                onClick={() => setReadOnly(!readOnly)}
                style={{ border: 'none' }}
              ><span className="toggle__knob" /></button>
              <span>{t('tasks.general.readOnlyState', { state: t(readOnly ? 'tasks.on' : 'tasks.off') })}</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
              <button
                className={`toggle${collect ? ' toggle--on' : ''}`}
                aria-pressed={collect}
                aria-label={t('tasks.general.collect')}
                onClick={() => setCollect(!collect)}
                style={{ border: 'none' }}
              ><span className="toggle__knob" /></button>
              <span>{t('tasks.general.collectState', { state: t(collect ? 'tasks.on' : 'tasks.off') })}</span>
              <InfoButton open={info} label={t('tasks.compose.collectInfo')} onClick={() => setInfo(!info)} />
            </span>
          </div>
          <button className="btn btn--solid" style={{ padding: '0 14px' }} disabled={starting} onClick={() => void start()}>{t('tasks.general.start')}</button>
        </div>
      </div>
      {info && <p className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>{collectInfoGeneral()}</p>}
      {notice && <div className="alert">{notice}</div>}

      {conversations.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '6px 0' }}>
            <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: 'var(--ink-60)' }}>
              {showAll ? t('tasks.general.all') : t('tasks.general.recent')}
            </h3>
            {conversations.length > RECENT && (
              <button
                style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'var(--ink-60)', textDecoration: 'underline', cursor: 'pointer' }}
                onClick={() => setShowAll(!showAll)}
              >{showAll ? t('tasks.general.recentOnly') : t('tasks.general.all')}</button>
            )}
          </div>
          {shown.map((r, i) => (
            <ConversationRow key={r.id} run={r} last={i === shown.length - 1} deletable={showAll} />
          ))}
        </div>
      )}
    </section>
  );
}

function ConversationRow({ run, last, deletable }: { run: Run; last: boolean; deletable: boolean }) {
  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        borderTop: '1px solid var(--rule)', borderBottom: last ? '1px solid var(--rule)' : undefined,
      }}
    >
      <button
        onClick={() => void watchRun(run.id)}
        style={{
          flex: 1, minWidth: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16,
          padding: '11px 8px', background: 'none', border: 0, font: 'inherit', color: 'var(--ink)', textAlign: 'left', cursor: 'pointer',
        }}
      >
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{run.taskTitle}</span>
        <ConversationState run={run} />
      </button>
      {deletable && !isLive(run) && (
        <button
          aria-label={t('tasks.general.delete')}
          style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--ink-60)', fontSize: 14, padding: 4 }}
          onClick={() => {
            if (confirm(t('tasks.general.confirmDelete'))) void send({ type: 'run:delete', runId: run.id });
          }}
        >🗑</button>
      )}
    </div>
  );
}

// State in the inversion vocabulary: a filled pill when it wants you, mono
// text otherwise.
function ConversationState({ run }: { run: Run }) {
  const pill = (text: string) => (
    <span style={{ background: 'var(--ink)', color: 'var(--paper)', fontSize: 11, padding: '1px 6px', borderRadius: 'var(--r-ctrl)', whiteSpace: 'nowrap', flex: 'none' }}>{text}</span>
  );
  const meta = (text: string) => (
    <span className="mono meta" style={{ color: 'var(--ink-60)', flex: 'none', whiteSpace: 'pre' }}>{text}</span>
  );
  if (run.state === 'paused:input') return pill(t('tasks.general.waiting'));
  if (run.state === 'paused:gate') return pill(t('tasks.general.approval'));
  if (run.state === 'queued' && run.error?.startsWith('no-access:')) return pill(t('tasks.general.siteAccess'));
  if (run.state === 'paused:detached') return pill(t('tasks.general.paused'));
  if (run.state === 'paused:credits') return pill(t('tasks.general.noCredits'));
  if (run.state === 'paused:licence') return pill(t('tasks.general.noLicence'));
  if (run.state === 'paused:auth') return pill(t(isKeyProblem(run) ? 'tasks.general.keyProblem' : 'tasks.general.signIn'));
  if (isLive(run)) {
    return (
      <span className="mono meta" style={{ color: 'var(--ink)', flex: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>
        {t('tasks.general.working', { n: run.stepCount })}
      </span>
    );
  }
  const when = relTime(run.lastActivityAt ?? run.endedAt ?? run.startedAt);
  const steps = tn('count.steps', run.stepCount);
  const label = run.archived ? t('tasks.general.archived')
    : run.state === 'complete' ? t('tasks.general.done')
      : run.state === 'stopped:stuck' ? t('tasks.general.stuck')
        : run.state === 'stopped:user' ? t('tasks.general.stopped')
          : t('tasks.general.ended');
  return meta(`${label}  ${steps}  ${when}`);
}
