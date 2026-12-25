// General (approved canvas: the Tasks tab with General above Automations).
// One instruction box that starts a conversation with the agent — no step
// limit, every approved site — and the latest conversations under it.
// Conversations play out in the side panel; this is only where they start.
import { useEffect, useMemo, useState } from 'react';
import { getSetting } from '../../src/memory/db';
import { send } from '../../src/shared/messages';
import { refusalFor } from '../../src/shared/concurrency';
import { approvedOrigins } from '../../src/shared/origins';
import { isLive } from '../../src/shared/run-stats';
import { openPanel, watchRun } from '../../src/ui/panel';
import { relTime } from '../../src/ui/shared';
import { COLLECT_INFO_GENERAL, InfoButton } from '../../src/ui/InfoButton';
import type { Run } from '../../src/shared/types';

// Granted host permissions, minus model providers — the count the agent can
// actually use. Re-read on focus: a grant in Settings or the panel changes it.
export function useApprovedSites(): string[] {
  const [sites, setSites] = useState<string[]>([]);
  useEffect(() => {
    const refresh = async () => {
      const { origins = [] } = await chrome.permissions.getAll();
      const worker = await getSetting<string>('backend.workerUrl', 'http://localhost:8787');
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
    if (refusal) return setNotice(refusal);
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
        <h2 id="h-general" className="h3">General</h2>
        <span style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
          <span className="mono meta">{status}</span>
          {/* The only in-product route to Settings when no run is live — the
              panel's identical ⚙ is unreachable until a run opens it. */}
          <a
            href={chrome.runtime.getURL('options.html')}
            target="_blank"
            rel="noreferrer"
            aria-label="Settings"
            title="Settings"
            style={{ color: 'var(--ink-60)', textDecoration: 'none', fontSize: 16, lineHeight: 1 }}
          >⚙</a>
        </span>
      </div>
      <p className="prose" style={{ margin: 0, color: 'var(--ink-60)' }}>
        Tell the agent what to do. It can use every site you&rsquo;ve approved, and asks before anything that can&rsquo;t be undone.
      </p>

      <div style={{ border: '1px solid var(--rule)', borderRadius: 'var(--r-card)', padding: '12px 12px 10px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label htmlFor="instruction" className="sr-only">Instruction</label>
        <textarea
          id="instruction"
          rows={2}
          placeholder="Tell the agent what you need done"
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
                ? 'No approved sites yet — it asks the first time'
                : `Can use ${sites.length} approved site${sites.length === 1 ? '' : 's'}`}
            </a>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
              <button
                className={`toggle${readOnly ? ' toggle--on' : ''}`}
                aria-pressed={readOnly}
                aria-label="Read only"
                onClick={() => setReadOnly(!readOnly)}
                style={{ border: 'none' }}
              ><span className="toggle__knob" /></button>
              <span>Read only — {readOnly ? 'on' : 'off'}</span>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
              <button
                className={`toggle${collect ? ' toggle--on' : ''}`}
                aria-pressed={collect}
                aria-label="Collect data"
                onClick={() => setCollect(!collect)}
                style={{ border: 'none' }}
              ><span className="toggle__knob" /></button>
              <span>Collect data — {collect ? 'on' : 'off'}</span>
              <InfoButton open={info} label="What Collect data does" onClick={() => setInfo(!info)} />
            </span>
          </div>
          <button className="btn btn--solid" style={{ padding: '0 14px' }} disabled={starting} onClick={() => void start()}>Start</button>
        </div>
      </div>
      {info && <p className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>{COLLECT_INFO_GENERAL}</p>}
      {notice && <div className="alert">{notice}</div>}

      {conversations.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '6px 0' }}>
            <h3 style={{ margin: 0, fontSize: 13, fontWeight: 500, color: 'var(--ink-60)' }}>
              {showAll ? 'All conversations' : 'Recent'}
            </h3>
            {conversations.length > RECENT && (
              <button
                style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'var(--ink-60)', textDecoration: 'underline', cursor: 'pointer' }}
                onClick={() => setShowAll(!showAll)}
              >{showAll ? 'Show recent only' : 'All conversations'}</button>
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
          aria-label="Delete conversation"
          style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--ink-60)', fontSize: 14, padding: 4 }}
          onClick={() => {
            if (confirm('Delete this conversation and its steps?')) void send({ type: 'run:delete', runId: run.id });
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
  if (run.state === 'paused:input') return pill('Waiting on you');
  if (run.state === 'paused:gate') return pill('Needs your approval');
  if (run.state === 'queued' && run.error?.startsWith('no-access:')) return pill('Needs site access');
  if (run.state === 'paused:detached') return pill('Paused');
  if (run.state === 'paused:credits') return pill('Out of credits');
  if (run.state === 'paused:auth') return pill('Sign-in needed');
  if (isLive(run)) {
    return (
      <span className="mono meta" style={{ color: 'var(--ink)', flex: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>
        Working, step {run.stepCount}
      </span>
    );
  }
  const when = relTime(run.lastActivityAt ?? run.endedAt ?? run.startedAt);
  const steps = `${run.stepCount} step${run.stepCount === 1 ? '' : 's'}`;
  if (run.archived) return meta(`Archived  ${steps}  ${when}`);
  if (run.state === 'complete') return meta(`Done  ${steps}  ${when}`);
  if (run.state === 'stopped:stuck') return meta(`Stuck  ${steps}  ${when}`);
  if (run.state === 'stopped:user') return meta(`Stopped  ${steps}  ${when}`);
  return meta(`Ended  ${steps}  ${when}`);
}
