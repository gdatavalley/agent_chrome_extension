// Side panel — a run viewer, nothing else (UI spec §9). The header is always
// the current task name. All state renders from Dexie via liveQuery; the
// ledger is aria-live and each step is a list item (§13 accessibility).
import { useEffect, useRef, useState } from 'react';
import {
  db, useLiveQuery, useMeter, useRun, useRunSteps, useBilling,
  duration, creditHeadline, creditSubline,
} from '../../src/ui/shared';
import { Ledger } from '../../src/ui/Ledger';
import { PickerBox, pendingPicker, usePicker } from '../../src/ui/ColumnPicker';
import type { Segment } from '../../src/ui/segments';
import { send } from '../../src/shared/messages';
import { displayOrigin } from '../../src/shared/origins';
import { costLabel, formatTokens } from '../../src/shared/run-stats';
import { DEFAULT_COLLECT_LIMITS } from '../../src/collect/dedupe';
import { conversationUsage, formatTokens as formatLimitTokens, type ConversationUsage } from '../../src/collect/limit';
import { dateLabel, exportFileName, toCsv } from '../../src/collect/export';
import { getSetting } from '../../src/memory/db';
import { COLLECT_INFO_GENERAL, InfoButton } from '../../src/ui/InfoButton';
import {
  DEFAULT_GUARDRAILS, conversationLimit, isTerminal,
  type DataRow, type Dataset, type Gate, type GuardrailDefaults, type Run, type Step,
} from '../../src/shared/types';

function useCurrentRunId(): string | undefined {
  const [runId, setRunId] = useState<string | undefined>();
  useEffect(() => {
    void chrome.storage.session.get('panel.currentRunId').then((v) => {
      if (v['panel.currentRunId']) setRunId(v['panel.currentRunId'] as string);
    });
    const sub = (changes: Record<string, chrome.storage.StorageChange>) => {
      const c = changes['panel.currentRunId'];
      if (c?.newValue) setRunId(c.newValue as string);
    };
    chrome.storage.session.onChanged.addListener(sub);
    return () => chrome.storage.session.onChanged.removeListener(sub);
  }, []);
  // Fall back to the most recent NON-TERMINAL run, as the comment always
  // claimed — the old code took the most recent run of any state, so opening
  // the panel in a fresh session (panel.currentRunId lives in session storage)
  // resurrected a run that had finished days ago and presented it as current.
  const latestActive = useLiveQuery(async () => {
    if (runId) return undefined;
    const runs = await db.runs.toArray();
    return runs
      .filter((r) => !isTerminal(r.state))
      .sort((a, b) => b.startedAt - a.startedAt)[0]?.id;
  }, [runId]);
  return runId ?? latestActive;
}

export function App() {
  const runId = useCurrentRunId();
  const run = useRun(runId);
  const steps = useRunSteps(runId);
  const gates = useLiveQuery(
    async () => (runId ? db.gates.where('runId').equals(runId).toArray() : []),
    [runId],
  );

  if (!run) {
    return (
      <div className="panel" style={{ minHeight: '100vh', border: 'none', borderRadius: 0 }}>
        <div className="panel__body">
          <p className="prose" style={{ color: 'var(--ink-60)' }}>No run to show yet.</p>
        </div>
      </div>
    );
  }

  const pendingGate = gates?.find((g) => g.status === 'pending');

  if (run.kind === 'general') return <GeneralPanel run={run} steps={steps ?? []} gate={pendingGate} />;

  const picking = run.state === 'paused:input' ? pendingPicker(steps ?? []) : undefined;
  if (picking) return <PickerPanel key={picking.id} run={run} steps={steps ?? []} step={picking} />;

  return (
    <div className="panel" style={{ minHeight: '100vh', border: 'none', borderRadius: 0 }}>
      <div className="panel__header">
        <span className="panel__title">{run.setup ? 'Setting up the columns' : run.taskTitle}</span>
        <a
          href={chrome.runtime.getURL('options.html')}
          target="_blank"
          rel="noreferrer"
          aria-label="Settings"
          style={{ color: 'var(--ink-60)', textDecoration: 'none', fontSize: 16 }}
        >⚙</a>
      </div>
      <div className="panel__body">
        {run.error?.startsWith('no-access:') ? (
          <Blocked run={run} origin={run.error.slice('no-access:'.length)} />
        ) : (
          <Body run={run} steps={steps ?? []} gate={pendingGate} />
        )}
      </div>
      <Footer run={run} />
    </div>
  );
}

function Body({ run, steps, gate }: { run: Run; steps: Step[]; gate?: Gate }) {
  switch (run.state) {
    case 'planning':
    case 'running':
    case 'queued':
      return (
        <>
          {run.state !== 'running' && <div className="lead" style={{ marginBottom: 18 }}>Reading the page…</div>}
          <Ledger steps={steps} activeN={run.stepCount} scroll />
          {gate && <ConfirmGate gate={gate} />}
        </>
      );
    case 'paused:gate':
      return (
        <>
          <Ledger steps={steps} activeN={run.stepCount} scroll />
          {gate && <ConfirmGate gate={gate} />}
        </>
      );
    case 'paused:detached':
      return (
        <>
          <Ledger steps={steps} activeN={run.stepCount} scroll />
          <DetachedNotice run={run} />
        </>
      );
    case 'paused:credits':
      return <OutOfCredits run={run} />;
    case 'paused:auth':
      return (
        <>
          <Ledger steps={steps} activeN={run.stepCount} scroll />
          <SignInNotice run={run} />
        </>
      );
    case 'paused:input':
      // The column picker has its own screen; this is the moment between a
      // decision and the run taking it up again.
      return (
        <>
          <Ledger steps={steps} activeN={run.stepCount} scroll />
          <div className="lead" style={{ marginTop: 12 }}>Working on it…</div>
        </>
      );
    case 'stopped:stuck':
      return <Stuck run={run} steps={steps} />;
    case 'complete':
      return <Complete run={run} />;
    default:
      return (
        <>
          <Ledger steps={steps} activeN={run.stepCount} scroll />
          <div className="lead" style={{ margin: '12px 0 8px' }}>Stopped after {stepsLabel(run.stepCount)}</div>
          {run.error && <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>{run.error}</p>}
        </>
      );
  }
}

// ---------------------------------------------------------- collect data ---
// Approved canvas: "Side panel, choosing the columns during setup". The run is
// paused (no slot, no debugger) until the user confirms; Confirm lives in the
// footer, where Stop is while a run works.

function PickerPanel({ run, steps, step }: { run: Run; steps: Step[]; step: Step }) {
  const task = useLiveQuery(() => db.tasks.get(run.taskId).then((t) => t ?? null), [run.taskId]);
  if (task === undefined) return null; // loading: the cap starts from the saved one
  return <PickerPanelBody run={run} steps={steps} step={step} maxNew={task?.collect?.maxNewPerRun ?? DEFAULT_COLLECT_LIMITS.maxNew} draft={task?.draft === true} />;
}

function PickerPanelBody({
  run, steps, step, maxNew, draft,
}: { run: Run; steps: Step[]; step: Step; maxNew: number; draft: boolean }) {
  const m = usePicker(run.id, step, maxNew);
  const page = step.picker!.pageUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  return (
    <div className="panel" style={{ minHeight: '100vh', border: 'none', borderRadius: 0 }}>
      <div className="panel__header">
        <span className="panel__title">{run.setup ? 'Setting up the columns' : run.taskTitle}</span>
        <a
          href={chrome.runtime.getURL('options.html')}
          target="_blank"
          rel="noreferrer"
          aria-label="Settings"
          style={{ color: 'var(--ink-60)', textDecoration: 'none', fontSize: 16 }}
        >⚙</a>
      </div>
      <div className="mono meta" style={{ padding: '12px 16px', borderBottom: '1px solid var(--rule)', color: 'var(--ink-60)', lineHeight: 1.7 }}>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page}</div>
        <div>read only {run.readOnly ? 'on' : 'off'} / {draft ? 'nothing saved yet' : 'nothing changes until you confirm'}</div>
      </div>
      <div className="panel__body">
        <Ledger steps={steps.filter((s) => s.id !== step.id)} activeN={run.stepCount} />
        <PickerBox model={m} variant="setup" />
      </div>
      <div className="panel__footer" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button className="btn btn--solid btn--block" disabled={m.busy || m.kept === 0} onClick={m.confirm}>
          Confirm {m.kept} {m.kept === 1 ? 'column' : 'columns'}
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <button className="btn btn--ghost" style={{ padding: 0 }} disabled={m.busy} onClick={m.cancel}>Cancel setup</button>
          <span className="mono meta" style={{ whiteSpace: 'pre' }}>{`${run.stepCount} ${run.stepCount === 1 ? 'step' : 'steps'}  ${costLabel(run)}`}</span>
        </div>
      </div>
    </div>
  );
}

// "new in this run": the first few rows a collecting run saved.
function NewRows({ run }: { run: Run }) {
  const id = run.collected?.datasetId;
  const data = useLiveQuery(async () => {
    if (!id) return null;
    const [table, rows] = await Promise.all([
      db.datasets.get(id),
      db.rows.where('runId').equals(run.id).filter((r) => r.datasetId === id).limit(5).toArray(),
    ]);
    return table ? { table, rows } : null;
  }, [id, run.id]);
  if (!data || data.rows.length === 0) return null;
  const [lead, main] = previewColumns(data.table, data.rows);
  return (
    <div style={{ marginTop: 16, borderTop: '1px solid var(--rule)', paddingTop: 12 }}>
      <div className="mono meta" style={{ color: 'var(--ink-60)', marginBottom: 8 }}>new in this run</div>
      {data.rows.map((r: DataRow, i) => (
        <div key={r.id} style={{
          display: 'flex', gap: 10, padding: '8px 0', borderTop: '1px solid var(--rule)',
          borderBottom: i === data.rows.length - 1 ? '1px solid var(--rule)' : undefined,
        }}>
          {lead && <span className="mono meta" style={{ color: 'var(--ink-60)', width: 64, flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dateLabel(r.values[lead] ?? '', true)}</span>}
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
            {main ? r.values[main] ?? '' : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

// A date (or number) beside the main text, when the table has them. The
// main text is the text column with the longest values in these rows: the
// post itself rather than its author's name.
function previewColumns(table: Dataset, rows: DataRow[]): [string | undefined, string | undefined] {
  const cols = table.columns;
  const lead = cols.find((c) => c.kind === 'date') ?? cols.find((c) => c.kind === 'number');
  const length = (id: string) => rows.reduce((sum, r) => sum + (r.values[id]?.length ?? 0), 0);
  const texts = cols.filter((c) => c.kind === 'text' && c.id !== lead?.id).sort((a, b) => length(b.id) - length(a.id));
  const main = texts[0] ?? cols.find((c) => c.id !== lead?.id);
  return [lead?.id, main?.id];
}


function DetachedNotice({ run }: { run: Run }) {
  return (
    <>
      <div className="lead" style={{ marginBottom: 12 }}>Paused</div>
      <div className="alert" style={{ marginBottom: 18 }}>
        <p style={{ margin: 0, lineHeight: 1.55 }}>
          {run.detachReason === 'replaced_with_devtools'
            ? 'DevTools took over this tab, so the agent lost control.'
            : run.detachReason === 'target_closed'
              ? 'The tab was closed, so the agent lost control.'
              : 'The debugging bar was dismissed, so the agent lost control.'}
          {' '}Nothing was lost — it can pick up from step {run.stepCount}.
        </p>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn--solid" onClick={() => void send({ type: 'run:resume', runId: run.id })}>Resume</button>
        <button className="btn btn--outline" onClick={() => void send({ type: 'run:stop', runId: run.id })}>Stop</button>
      </div>
    </>
  );
}

function SignInNotice({ run }: { run: Run }) {
  return (
    <>
      <div className="lead" style={{ marginBottom: 12 }}>Sign-in needed</div>
      <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 16px' }}>
        Your session expired. The run is paused at step {run.stepCount} and resumes once you sign in again.
      </p>
      <a className="btn btn--solid" href={chrome.runtime.getURL('options.html') + '#account'} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>Sign in</a>
    </>
  );
}

// ------------------------------------------------- general conversations ---
// Approved canvas: "General, working" and "General, waiting on you". The
// ledger stays a ledger — your instructions are "you" rows, earlier ones fold
// to their outcome — and the footer always has a box to add an instruction.
// There are no separate Complete or Stuck screens: the conversation carries on.

function useConversationLimit(): number {
  const g = useLiveQuery(() => getSetting<GuardrailDefaults>('guardrails', DEFAULT_GUARDRAILS), []);
  return conversationLimit(g ?? DEFAULT_GUARDRAILS);
}

function GeneralPanel({ run, steps, gate }: { run: Run; steps: Step[]; gate?: Gate }) {
  const sites = run.origins.length > 0 ? run.origins.map(displayOrigin).join('  ') : 'no approved sites yet';
  const limit = useConversationLimit();
  const usage = conversationUsage(run.tokens, limit);
  // The column picker sits in the conversation, in place of its ledger row.
  const picking = run.state === 'paused:input' ? pendingPicker(steps) : undefined;
  const shown = picking ? steps.filter((s) => s.id !== picking.id) : steps;
  const afterDone = (d: Step, seg: Segment) => <AfterDone run={run} done={d} segment={seg} />;
  return (
    <div className="panel" style={{ minHeight: '100vh', border: 'none', borderRadius: 0 }}>
      <div className="panel__header">
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span className="panel__title">General</span>
          {run.archived && <span className="pill">Archived</span>}
        </span>
        <a
          href={chrome.runtime.getURL('options.html')}
          target="_blank"
          rel="noreferrer"
          aria-label="Settings"
          style={{ color: 'var(--ink-60)', textDecoration: 'none', fontSize: 16 }}
        >⚙</a>
      </div>
      <div className="mono meta" style={{ padding: '12px 16px', borderBottom: '1px solid var(--rule)', color: 'var(--ink-60)', lineHeight: 1.7 }}>
        <div style={{ whiteSpace: 'pre-wrap' }}>can use  {sites}</div>
        <div>read only {run.readOnly ? 'on' : 'off'} / no step limit / {run.collect ? 'collect data on' : 'approvals on'}</div>
        {usage.warn ? (
          <>
            <div
              role="meter"
              aria-label="Tokens used"
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={usage.used}
              style={{ marginTop: 6, height: 4, borderRadius: 2, background: 'var(--rule)', overflow: 'hidden' }}
            >
              <div style={{ width: `${usage.fraction * 100}%`, height: '100%', background: 'var(--ink)' }} />
            </div>
            <div style={{ marginTop: 4, color: 'var(--ink)' }}>{limitTokens(usage.used)} of {limitTokens(limit)} tokens</div>
          </>
        ) : (
          <div>{limitTokens(usage.used)} of {limitTokens(limit)} tokens</div>
        )}
      </div>
      <div className="panel__body">
        {run.state === 'queued' && run.error?.startsWith('no-access:') ? (
          <>
            <Ledger steps={shown} activeN={run.stepCount} fold scroll renderAfterDone={afterDone} />
            <div style={{ marginTop: 16 }}>
              <Blocked run={run} origin={run.error.slice('no-access:'.length)} />
            </div>
          </>
        ) : (
          <>
            <Ledger steps={shown} activeN={run.stepCount} fold scroll renderAfterDone={afterDone} />
            {picking && <GeneralPicker key={picking.id} run={run} step={picking} />}
            {gate && <ConfirmGate gate={gate} />}
            <GeneralStatus run={run} picking={picking != null} />
          </>
        )}
      </div>
      {run.archived ? <ArchivedFooter run={run} /> : <Composer run={run} usage={usage} />}
    </div>
  );
}

function GeneralPicker({ run, step }: { run: Run; step: Step }) {
  const m = usePicker(run.id, step);
  return <PickerBox model={m} variant="general" />;
}

// 430000 → "430K", for the conversation limit.
function limitTokens(n: number): string {
  return formatLimitTokens(n);
}

// Under each Done row: what that instruction took, and a way to keep it. A
// Done row that collected a table also links to it.
function AfterDone({ run, done, segment }: { run: Run; done: Step; segment: Segment }) {
  const [error, setError] = useState<string | null>(null);
  const actions = segment.rows.filter((s) => s.kind === 'action').length;
  const since = segment.instruction?.ts ?? run.startedAt;
  const tasksUrl = chrome.runtime.getURL('tasks.html');
  const save = done.id != null && (
    <a href={tasksUrl + `#compose-from/${run.id}/${done.id}`} target="_blank" rel="noreferrer">Save as automation</a>
  );
  return (
    <>
      <div className="mono meta" style={{ marginTop: 4, color: 'var(--ink-60)', whiteSpace: 'pre' }}>
        {`${actions} step${actions === 1 ? '' : 's'}  ${duration(since, done.ts)}`}
        {done.tokens != null ? `  ${formatTokens(done.tokens)} tokens` : ''}
      </div>
      {done.datasetId ? (
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 6 }}>
          <a href={tasksUrl + `#data/${encodeURIComponent(done.datasetId)}`} target="_blank" rel="noreferrer">View data</a>
          <button
            style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
            onClick={() => void downloadCsv(done.datasetId!).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))}
          >Download CSV</button>
          {save}
        </div>
      ) : (
        save && <div style={{ marginTop: 6 }}>{save}</div>
      )}
      {error && <div className="alert" style={{ marginTop: 8 }}>{error}</div>}
    </>
  );
}

async function downloadCsv(datasetId: string): Promise<void> {
  const [table, rows] = await Promise.all([
    db.datasets.get(datasetId),
    db.rows.where('datasetId').equals(datasetId).toArray(),
  ]);
  if (!table) throw new Error('That table no longer exists.');
  rows.sort((a, b) => b.collectedAt - a.collectedAt || (a.id ?? 0) - (b.id ?? 0));
  const url = URL.createObjectURL(new Blob([toCsv(table.columns, rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = exportFileName(table.title, 'csv');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function GeneralStatus({ run, picking }: { run: Run; picking: boolean }) {
  const line = (text: string) => <p className="prose" style={{ color: 'var(--ink-60)', margin: '12px 0 0' }}>{text}</p>;
  switch (run.state) {
    case 'paused:input':
      return picking
        ? line(`Paused at step ${run.stepCount}. Nothing is saved until you confirm, or say below what to change.`)
        : line(`Paused at step ${run.stepCount}. Nothing is lost: it carries on from there when you answer, and leaves the tab alone until then.`);
    case 'paused:detached':
      return <div style={{ marginTop: 16 }}><DetachedNotice run={run} /></div>;
    case 'paused:credits':
      return <div style={{ marginTop: 16 }}><OutOfCredits run={run} /></div>;
    case 'paused:auth':
      return <div style={{ marginTop: 16 }}><SignInNotice run={run} /></div>;
    case 'stopped:user':
      return line(`Stopped at step ${run.stepCount}. Send another instruction to carry on.`);
    case 'stopped:stuck':
      return line("Couldn't make progress. Rephrase it, or say what to try, below.");
    case 'stopped:cap':
      return run.error ? line(run.error) : null;
    default:
      return null;
  }
}

// Always there. While the agent works, Stop is the one solid button and Send
// is outlined (a new instruction changes course mid-run); otherwise Send is
// solid. Enter sends, Shift+Enter adds a line. Collect data applies to what
// you send while it's on.
function Composer({ run, usage }: { run: Run; usage: ConversationUsage }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [info, setInfo] = useState(false);
  const working = run.state === 'running' || run.state === 'planning'
    || (run.state === 'queued' && !run.error) || run.state === 'paused:gate';
  const waiting = run.state === 'paused:input';
  const collect = run.collect === true;

  const submit = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setError(null);
    setSending(true);
    try {
      await send({ type: 'general:send', runId: run.id, text: t });
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const toggleCollect = () => {
    setError(null);
    void send({ type: 'general:collect', runId: run.id, on: !collect })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };

  const meta = working
    ? `step ${run.stepCount}  ${costLabel(run)}`
    : `${run.stepCount} step${run.stepCount === 1 ? '' : 's'}  ${costLabel(run)}`;

  return (
    <div className="panel__footer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {usage.warn && !usage.over && (
        <div role="status" style={{ borderLeft: '2px solid var(--ink)', background: 'var(--wash)', padding: '10px 12px', fontSize: 12, lineHeight: 1.6 }}>
          This conversation has used {limitTokens(usage.used)} of its {limitTokens(usage.limit)} tokens. At {limitTokens(usage.limit)} it&rsquo;s archived and you start a new one. Each step resends the conversation so far, so a new one also costs less.
        </div>
      )}
      {error && <div className="alert">{error}</div>}
      <div style={{
        border: `1px solid ${waiting ? 'var(--ink)' : 'var(--rule)'}`,
        outline: waiting ? '2px solid var(--ink)' : undefined, outlineOffset: 2,
        borderRadius: 'var(--r-ctrl)', padding: '8px 10px', display: 'flex', alignItems: 'flex-end', gap: 8,
      }}>
        <label htmlFor="add" className="sr-only">{waiting ? 'Answer, or give a new instruction' : 'Add an instruction'}</label>
        <textarea
          id="add"
          rows={2}
          value={text}
          placeholder={waiting ? 'Answer, or give a new instruction' : working ? 'Add to the instruction, or change course' : 'Give another instruction'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          style={{ flex: 1, minWidth: 0, background: 'transparent', border: 0, outline: 'none', color: 'var(--ink)', font: 'inherit', lineHeight: 1.5, resize: 'none', padding: 0 }}
        />
        {working && (
          <button className="btn btn--outline" style={{ height: 28, padding: '0 10px', flex: 'none' }} disabled={sending} onClick={() => void submit()}>Send</button>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          className={`toggle${collect ? ' toggle--on' : ''}`}
          aria-pressed={collect}
          aria-label={`Collect data, ${collect ? 'on' : 'off'}`}
          onClick={toggleCollect}
          style={{ border: 'none' }}
        ><span className="toggle__knob" /></button>
        <span>Collect data — {collect ? 'on' : 'off'}</span>
        <InfoButton open={info} label="What Collect data does" onClick={() => setInfo(!info)} />
      </div>
      {info && <p className="meta" style={{ margin: 0, color: 'var(--ink-60)', lineHeight: 1.6 }}>{COLLECT_INFO_GENERAL}</p>}
      {working ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn btn--solid" style={{ flex: 1 }} onClick={() => void send({ type: 'run:stop', runId: run.id })}>Stop</button>
          <span className="mono meta" style={{ flex: 'none', whiteSpace: 'pre' }}>{meta}</span>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span className="mono meta" style={{ whiteSpace: 'pre' }}>{meta}</span>
          <button className="btn btn--solid" style={{ padding: '0 16px' }} disabled={sending} onClick={() => void submit()}>Send</button>
        </div>
      )}
    </div>
  );
}

// Approved canvas: "General conversation archived at its token limit". The
// conversation stays readable; a new one starts with the same settings.
function ArchivedFooter({ run }: { run: Run }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const start = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setError(null);
    setSending(true);
    try {
      const out = await send<{ runId: string }>({ type: 'general:start', instruction: t, readOnly: run.readOnly, collect: run.collect === true });
      await send({ type: 'panel:watch', runId: out.runId });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="panel__footer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p style={{ margin: 0, color: 'var(--ink-60)' }}>You can still read this conversation and download its data, but not send to it.</p>
      {error && <div className="alert">{error}</div>}
      <div style={{ border: '1px solid var(--rule)', borderRadius: 'var(--r-ctrl)', padding: '8px 10px' }}>
        <label htmlFor="new-conversation" className="sr-only">Start a new conversation</label>
        <textarea
          id="new-conversation"
          rows={2}
          value={text}
          placeholder="Start a new conversation"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void start();
            }
          }}
          style={{ width: '100%', boxSizing: 'border-box', background: 'transparent', border: 0, outline: 'none', color: 'var(--ink)', font: 'inherit', lineHeight: 1.5, resize: 'none', padding: 0 }}
        />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <span style={{ fontSize: 12, color: 'var(--ink-60)' }}>Same sites and settings, without this history.</span>
        <button className="btn btn--solid" style={{ padding: '0 16px', flex: 'none' }} disabled={sending} onClick={() => void start()}>Start</button>
      </div>
    </div>
  );
}

// Confirm gate (UI §9.3): inline in the ledger, role=alertdialog, names the
// literal element, --alarm rule + "This can't be undone.", outcome-named
// buttons, no timeout, no default action. Enforced in code — this UI only
// renders what loop.ts already decided.
function ConfirmGate({ gate }: { gate: Gate }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
  }, []);
  const resolve = (approved: boolean) => void send({ type: 'gate:resolve', gateId: gate.id, approved });

  return (
    <div className="gate" role="alertdialog" aria-label="Needs your approval" ref={ref}>
      <div className="gate__title">
        <span aria-hidden>⚠</span>
        <span>Needs your approval</span>
      </div>
      <div className="gate__detail">{gate.detail}</div>
      <div className="gate__ref">{gate.ref}</div>
      {gate.irreversible && <div className="gate__detail" style={{ marginBottom: 0 }}>This can&rsquo;t be undone.</div>}
      <div className="gate__rule" />
      <div className="gate__actions">
        <button className="btn btn--outline" style={{ flex: 1 }} onClick={() => resolve(true)}>{gate.approveLabel}</button>
        <button className="btn btn--ghost" style={{ flex: 1 }} onClick={() => resolve(false)}>{gate.stopLabel}</button>
      </div>
    </div>
  );
}

function Stuck({ run, steps }: { run: Run; steps: Step[] }) {
  const last = [...steps].reverse().find((s) => s.kind === 'failure');
  return (
    <>
      <Ledger steps={steps} activeN={run.stepCount} scroll />
      <div className="lead" style={{ margin: '14px 0' }}>Stopped after {stepsLabel(run.stepCount)}</div>
      <div className="meta" style={{ marginBottom: 7 }}>What I tried</div>
      <div style={{ borderLeft: '2px solid var(--rule)', paddingLeft: 10, color: 'var(--ink-60)', lineHeight: 1.55, marginBottom: 16 }}>
        {last?.note ?? 'Looked for the element the task needs'}<br />
        Waited and retried
      </div>
      <div className="meta" style={{ marginBottom: 7 }}>What would help</div>
      <div style={{ lineHeight: 1.55, marginBottom: 18 }}>Show me where to click, or describe it differently.</div>
      <div style={{ display: 'flex', gap: 7 }}>
        <button className="btn btn--solid" onClick={() => void send({ type: 'run:show-me', runId: run.id }).catch(() => {})}>Show me</button>
        <button className="btn btn--outline" onClick={() => void send({ type: 'run:resume', runId: run.id }).catch(() => {})}>Rephrase</button>
        <button className="btn btn--ghost" onClick={() => window.close()}>Done</button>
      </div>
    </>
  );
}

function OutOfCredits({ run }: { run: Run }) {
  return (
    <>
      <div className="lead" style={{ marginBottom: 12 }}>You&rsquo;re out of credits</div>
      <p style={{ color: 'var(--ink-60)', lineHeight: 1.55, margin: '0 0 16px' }}>
        This run stopped at step {run.stepCount}. Nothing was lost — it resumes from there once you top up.
      </p>
      <a className="btn btn--solid btn--block" style={{ marginBottom: 8, textDecoration: 'none' }}
         href={chrome.runtime.getURL('options.html') + '#spending'} target="_blank" rel="noreferrer">Top up — 3,000 for $5</a>
      <a className="btn btn--outline btn--block" style={{ marginBottom: 16, textDecoration: 'none' }}
         href={chrome.runtime.getURL('options.html') + '#spending'} target="_blank" rel="noreferrer">Upgrade to Pro — 14,000/mo</a>
      <p style={{ color: 'var(--ink-60)', lineHeight: 1.55, margin: 0, paddingTop: 14, borderTop: '1px solid var(--rule)' }}>
        Or <b style={{ color: 'var(--ink)', fontWeight: 500 }}>use your own API key</b> and run without credits.
      </p>
    </>
  );
}

function Complete({ run }: { run: Run }) {
  const task = useLiveQuery(() => db.tasks.get(run.taskId).then((t) => t ?? null), [run.taskId]);
  const [notice, setNotice] = useState<string | null>(null);
  const log = chrome.runtime.getURL('tasks.html') + `#automation/${run.taskId}/run/${run.id}`;
  const again = async () => {
    setNotice(null);
    try {
      const out = await send<{ runId: string }>({ type: 'run:start', taskId: run.taskId });
      await send({ type: 'panel:watch', runId: out.runId });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <span aria-hidden>✓</span>
        <span className="lead">Done</span>
      </div>
      {run.outcome && <p style={{ lineHeight: 1.55, margin: '0 0 10px' }}>{run.outcome}</p>}
      <div className="mono meta" style={{ color: 'var(--ink-60)', marginBottom: 14 }}>
        {stepsLabel(run.stepCount)} · {duration(run.startedAt, run.endedAt)} · {costLabel(run)}
      </div>
      {task?.draft && (
        <div className="alert" style={{ marginBottom: 14 }}>
          The automation isn&rsquo;t saved yet. Go back to the New automation tab and click Save.
        </div>
      )}
      {run.collected && <NewRows run={run} />}
      {notice && <div className="alert" style={{ marginTop: 14 }}>{notice}</div>}
      {run.collected && task ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <a className="btn btn--solid" style={{ flex: 1, textDecoration: 'none' }}
             href={chrome.runtime.getURL('tasks.html') + `#automation/${run.taskId}/data`} target="_blank" rel="noreferrer">View data</a>
          {!task.draft && <button className="btn btn--outline" onClick={() => void again()}>Run again</button>}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          {/* Deep link to THIS run on its automation's history page. */}
          <a className="btn btn--outline btn--block" style={{ textDecoration: 'none' }}
             href={log} target="_blank" rel="noreferrer">View full log</a>
        </div>
      )}
    </>
  );
}

// Blocked (UI §9.7): names the origin, notes it's revocable, lists what's
// already granted.
function Blocked({ run, origin }: { run: Run; origin: string }) {
  const [granted, setGranted] = useState<string[]>([]);
  useEffect(() => {
    void chrome.permissions.getAll().then((p) => setGranted(p.origins ?? []));
  }, []);
  const host = origin.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const general = run.kind === 'general';

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <span aria-hidden>🔒</span>
        <span className="lead">No access to this site</span>
      </div>
      <p style={{ lineHeight: 1.55, margin: '0 0 12px' }}>
        {general
          ? <>The agent wants to open <span className="mono" style={{ fontSize: 12 }}>{host}</span>, which isn&rsquo;t one of your approved sites. It waits here until you decide.</>
          : <>This automation needs permission for <span className="mono" style={{ fontSize: 12 }}>{host}</span> before it can run.</>}
      </p>
      <p style={{ color: 'var(--ink-60)', lineHeight: 1.55, margin: '0 0 18px' }}>
        You can revoke it any time in Settings.{general ? ' Or say below what it should do instead.' : ''}
      </p>
      <button
        className="btn btn--solid btn--block"
        style={{ marginBottom: general ? 8 : 20 }}
        onClick={() => {
          void send<{ granted: boolean }>({ type: 'permissions:request', origin }).then((r) => {
            if (r.granted) void send({ type: 'run:resume', runId: run.id });
          });
        }}
      >Grant access</button>
      {general && (
        <button
          className="btn btn--ghost btn--block"
          style={{ marginBottom: 20 }}
          onClick={() => void send({ type: 'run:stop', runId: run.id })}
        >Not now</button>
      )}
      {granted.length > 0 && (
        <>
          <div className="meta" style={{ paddingTop: 14, borderTop: '1px solid var(--rule)', marginBottom: 8 }}>Already granted</div>
          <div className="mono meta" style={{ color: 'var(--ink-60)', lineHeight: 1.8 }}>
            {granted.map((o) => <div key={o}>{o.replace(/^https?:\/\//, '').replace(/\/$/, '')}</div>)}
          </div>
        </>
      )}
    </>
  );
}

function Footer({ run }: { run: Run }) {
  const meter = useMeter();
  const live = run.state === 'running' || run.state === 'planning';
  if (live) {
    return (
      <div className="panel__footer" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button className="btn btn--solid" style={{ padding: '0 18px' }}
                onClick={() => void send({ type: 'run:stop', runId: run.id })}>Stop</button>
        <span className="mono meta">
          {run.stepCount === 0 ? 'not started' : `step ${run.stepCount} of ${run.maxSteps} · ${costLabel(run)}`}
        </span>
      </div>
    );
  }
  return (
    <div className="panel__footer">
      <MeterStrip meter={meter} />
    </div>
  );
}

function MeterStrip({ meter }: { meter: ReturnType<typeof useMeter> }) {
  // Hosted credit balance is advisory from the entitlement (§8.1b); the
  // ledger server-side is authoritative. BYOK shows tokens + dollars and gets
  // NO bar — there is no cap, so drawing one would invent a limit (UI §5).
  const { mode, remaining, allowance } = useBilling();

  if (mode === 'byok') {
    return (
      <div className="meter__label">
        {Math.round((meter?.byokTokens ?? 0) / 1000)}K tokens · ${(meter?.byokCostUsd ?? 0).toFixed(2)} this month<br />your key
      </div>
    );
  }
  if (mode === 'mock') {
    return <div className="meter__label">mock provider<br />nothing is being spent</div>;
  }
  return (
    <>
      <div className="meter__track">
        <div className="meter__fill" style={{ width: `${Math.min(100, (remaining / allowance) * 100)}%` }} />
      </div>
      <div className="meter__label">
        {creditHeadline(remaining, allowance)}<br />{creditSubline(remaining, allowance, meter)}
      </div>
    </>
  );
}

function stepsLabel(n: number): string {
  return `${n} ${n === 1 ? 'step' : 'steps'}`;
}
