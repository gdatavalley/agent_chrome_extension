// Side panel — a run viewer, nothing else (UI spec §9). The header is always
// the current task name. All state renders from Dexie via liveQuery; the
// ledger is aria-live and each step is a list item (§13 accessibility).
import { useEffect, useRef, useState } from 'react';
import {
  db, useLiveQuery, useMeter, useRun, useRunSteps, useBilling, useFreshBalance,
  duration, creditHeadline, creditSubline, meterFraction,
} from '../../src/ui/shared';
import { Ledger } from '../../src/ui/Ledger';
import { PickerBox, pendingPicker, usePicker } from '../../src/ui/ColumnPicker';
import { Buy, OwnKeySignIn, SignIn } from '../../src/ui/Purchase';
import type { Segment } from '../../src/ui/segments';
import { send } from '../../src/shared/messages';
import { displayOrigin } from '../../src/shared/origins';
import { costLabel, creditsLabel, formatTokens, formatUsdFixed, isKeyProblem } from '../../src/shared/run-stats';
import { DEFAULT_COLLECT_LIMITS } from '../../src/collect/dedupe';
import { conversationUsage, formatTokens as formatLimitTokens, type ConversationUsage } from '../../src/collect/limit';
import { csvDelimiter, dateLabel, exportFileName, toCsv } from '../../src/collect/export';
import { formatNumber, language, t, tn, type Key } from '../../src/i18n/core';
import { keyProblemOf, type KeyProblem } from '../../src/llm/paused';
import { errorText, gateApproveText, gateDetailText, noteText, outcomeText } from '../../src/i18n/log';
import { rich } from '../../src/i18n/rich';
import { getSetting } from '../../src/memory/db';
import { collectInfoGeneral, InfoButton } from '../../src/ui/InfoButton';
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

// The panel fills whatever width the user gives it (the card style it builds
// on is drawn at 360 px), a scroll bar beside it included.
const WHOLE_PANEL: React.CSSProperties = { width: '100%', minWidth: 0, minHeight: '100vh', border: 'none', borderRadius: 0 };

export function App() {
  useFreshBalance();
  const runId = useCurrentRunId();
  const run = useRun(runId);
  const steps = useRunSteps(runId);
  const gates = useLiveQuery(
    async () => (runId ? db.gates.where('runId').equals(runId).toArray() : []),
    [runId],
  );

  if (!run) {
    return (
      <div className="panel" style={WHOLE_PANEL}>
        <div className="panel__body">
          <p className="prose" style={{ color: 'var(--ink-60)' }}>{t('panel.noRun')}</p>
        </div>
      </div>
    );
  }

  const pendingGate = gates?.find((g) => g.status === 'pending');

  if (run.kind === 'general') return <GeneralPanel run={run} steps={steps ?? []} gate={pendingGate} />;

  const picking = run.state === 'paused:input' ? pendingPicker(steps ?? []) : undefined;
  if (picking) return <PickerPanel key={picking.id} run={run} steps={steps ?? []} step={picking} />;

  return (
    <div className="panel" style={WHOLE_PANEL}>
      <div className="panel__header">
        <span className="panel__title">{run.setup ? t('panel.setup.title') : run.taskTitle}</span>
        <SettingsLink />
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
          {run.state !== 'running' && <div className="lead" style={{ marginBottom: 18 }}>{t('panel.reading')}</div>}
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
    case 'paused:licence':
      return <LicenceNeeded run={run} />;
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
          <div className="lead" style={{ marginTop: 12 }}>{t('panel.working')}</div>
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
          <div className="lead" style={{ margin: '12px 0 8px' }}>{t('panel.stoppedAfter', { steps: stepsLabel(run.stepCount) })}</div>
          {run.error && <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>{errorText(run)}</p>}
        </>
      );
  }
}

// ---------------------------------------------------------- collect data ---
// Approved canvas: "Side panel, choosing the columns during setup". The run is
// paused (no slot, no debugger) until the user confirms; Confirm lives in the
// footer, where Stop is while a run works.

function PickerPanel({ run, steps, step }: { run: Run; steps: Step[]; step: Step }) {
  const task = useLiveQuery(() => db.tasks.get(run.taskId).then((found) => found ?? null), [run.taskId]);
  if (task === undefined) return null; // loading: the cap starts from the saved one
  return <PickerPanelBody run={run} steps={steps} step={step} maxNew={task?.collect?.maxNewPerRun ?? DEFAULT_COLLECT_LIMITS.maxNew} draft={task?.draft === true} />;
}

function PickerPanelBody({
  run, steps, step, maxNew, draft,
}: { run: Run; steps: Step[]; step: Step; maxNew: number; draft: boolean }) {
  const m = usePicker(run.id, step, maxNew);
  const page = step.picker!.pageUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  return (
    <div className="panel" style={WHOLE_PANEL}>
      <div className="panel__header">
        <span className="panel__title">{run.setup ? t('panel.setup.title') : run.taskTitle}</span>
        <SettingsLink />
      </div>
      <div className="mono meta" style={{ padding: '12px 16px', borderBottom: '1px solid var(--rule)', color: 'var(--ink-60)', lineHeight: 1.7 }}>
        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{page}</div>
        <div>{readOnlyText(run)} / {t(draft ? 'panel.setup.nothingSaved' : 'panel.setup.untilConfirm')}</div>
      </div>
      <div className="panel__body">
        <Ledger steps={steps.filter((s) => s.id !== step.id)} activeN={run.stepCount} />
        <PickerBox model={m} variant="setup" />
      </div>
      <div className="panel__footer" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button className="btn btn--solid btn--block" disabled={m.busy || m.kept === 0} onClick={m.confirm}>
          {tn('ui.picker.confirm', m.kept)}
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <button className="btn btn--ghost" style={{ padding: 0 }} disabled={m.busy} onClick={m.cancel}>{t('panel.setup.cancel')}</button>
          <span className="mono meta" style={{ whiteSpace: 'pre' }}>{`${stepsLabel(run.stepCount)}  ${costLabel(run)}`}</span>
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
      <div className="mono meta" style={{ color: 'var(--ink-60)', marginBottom: 8 }}>{t('panel.newRows')}</div>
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
      <div className="lead" style={{ marginBottom: 12 }}>{t('panel.paused')}</div>
      <div className="alert" style={{ marginBottom: 18 }}>
        <p style={{ margin: 0, lineHeight: 1.55 }}>
          {t(run.detachReason === 'replaced_with_devtools'
            ? 'panel.detached.devtools'
            : run.detachReason === 'target_closed'
              ? 'panel.detached.closed'
              : 'panel.detached.dismissed')}
          {' '}{t('panel.detached.nothingLost', { n: run.stepCount })}
        </p>
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn--solid" onClick={() => void send({ type: 'run:resume', runId: run.id })}>{t('panel.resume')}</button>
        <button className="btn btn--outline" onClick={() => void send({ type: 'run:stop', runId: run.id })}>{t('panel.stop')}</button>
      </div>
    </>
  );
}

// What the panel says about each problem with the user's own key, and which
// Settings section its link opens.
const KEY_NOTICES: Record<KeyProblem, { title: Key; body: Key; section: string }> = {
  missing: { title: 'panel.key.missing.title', body: 'panel.key.missing.body', section: 'keys' },
  refused: { title: 'panel.key.refused.title', body: 'panel.key.refused.body', section: 'keys' },
  balance: { title: 'panel.key.balance.title', body: 'panel.key.balance.body', section: 'keys' },
  model: { title: 'panel.key.model.title', body: 'panel.key.model.body', section: 'models' },
};

// The run waits for a sign-in, or for the user to fix their own key.
function SignInNotice({ run }: { run: Run }) {
  const { loaded, mode, signedIn } = useBilling();
  if (!loaded) return null;
  const problem = keyProblemOf(run.error);
  if (isKeyProblem(run) && problem) {
    // Each problem says what to do about it; none of them offers our credits.
    const { title, body, section } = KEY_NOTICES[problem];
    return (
      <>
        <div className="lead" style={{ marginBottom: 12 }}>{t(title)}</div>
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 16px' }}>
          {rich(body, { link: (chunk) => <SettingsAnchor section={section}>{chunk}</SettingsAnchor> })}
        </p>
        <ResumeOrStop run={run} ready />
      </>
    );
  }
  return (
    <>
      <div className="lead" style={{ marginBottom: 12 }}>{t(signedIn ? 'panel.signIn.done' : 'panel.signIn.title')}</div>
      {!signedIn && (mode === 'byok' ? <OwnKeySignIn /> : (
        <>
          <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 16px' }}>{t('panel.signIn.body')}</p>
          <SignIn />
        </>
      ))}
      <ResumeOrStop run={run} ready={signedIn} />
    </>
  );
}

// Under a notice that keeps a run waiting: Resume once nothing stands in its
// way, and always a way to give up, since a waiting run keeps its site busy.
function ResumeOrStop({ run, ready }: { run: Run; ready: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const resume = () => {
    setProblem(null);
    void send({ type: 'run:resume', runId: run.id })
      .catch((err: unknown) => setProblem(err instanceof Error ? err.message : String(err)));
  };
  return (
    <>
      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        {ready && <button className="btn btn--solid" onClick={resume}>{t('panel.resume')}</button>}
        <button
          className={`btn ${ready ? 'btn--outline' : 'btn--ghost'}`} style={ready ? undefined : { padding: 0 }}
          onClick={() => void send({ type: 'run:stop', runId: run.id })}
        >{t('panel.stop')}</button>
      </div>
      {problem && <div className="alert" style={{ marginTop: 12 }}>{problem}</div>}
    </>
  );
}

function SettingsAnchor({ section, children }: { section: string; children: string }) {
  return (
    <a
      href={`${chrome.runtime.getURL('options.html')}#${section}`} target="_blank" rel="noreferrer"
      style={{ color: 'var(--ink)', fontWeight: 500 }}
    >{children}</a>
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
  const sites = run.origins.length > 0 ? run.origins.map(displayOrigin).join('  ') : t('panel.general.noSites');
  const limit = useConversationLimit();
  const usage = conversationUsage(run.tokens, limit);
  // The column picker sits in the conversation, in place of its ledger row.
  const picking = run.state === 'paused:input' ? pendingPicker(steps) : undefined;
  const shown = picking ? steps.filter((s) => s.id !== picking.id) : steps;
  const afterDone = (d: Step, seg: Segment) => <AfterDone run={run} done={d} segment={seg} />;
  return (
    <div className="panel" style={WHOLE_PANEL}>
      <div className="panel__header">
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span className="panel__title">{t('panel.general.title')}</span>
          {run.archived && <span className="pill">{t('panel.general.archived')}</span>}
        </span>
        <SettingsLink />
      </div>
      <div className="mono meta" style={{ padding: '12px 16px', borderBottom: '1px solid var(--rule)', color: 'var(--ink-60)', lineHeight: 1.7 }}>
        <div style={{ whiteSpace: 'pre-wrap' }}>{t('panel.general.canUse', { sites })}</div>
        <div>{readOnlyText(run)} / {t('panel.general.noStepLimit')} / {t(run.collect ? 'panel.general.collectOn' : 'panel.general.approvalsOn')}</div>
        {usage.warn ? (
          <>
            <div
              role="meter"
              aria-label={t('panel.general.tokensUsed')}
              aria-valuemin={0}
              aria-valuemax={limit}
              aria-valuenow={usage.used}
              style={{ marginTop: 6, height: 4, borderRadius: 2, background: 'var(--rule)', overflow: 'hidden' }}
            >
              <div style={{ width: `${usage.fraction * 100}%`, height: '100%', background: 'var(--ink)' }} />
            </div>
            <div style={{ marginTop: 4, color: 'var(--ink)' }}>{t('panel.general.tokens', { used: limitTokens(usage.used), limit: limitTokens(limit) })}</div>
          </>
        ) : (
          <div>{t('panel.general.tokens', { used: limitTokens(usage.used), limit: limitTokens(limit) })}</div>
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
    <a href={tasksUrl + `#compose-from/${run.id}/${done.id}`} target="_blank" rel="noreferrer">{t('panel.done.saveAsAutomation')}</a>
  );
  return (
    <>
      <div className="mono meta" style={{ marginTop: 4, color: 'var(--ink-60)', whiteSpace: 'pre' }}>
        {`${stepsLabel(actions)}  ${duration(since, done.ts)}`}
        {done.tokens != null ? `  ${t('count.tokens', { n: formatTokens(done.tokens) })}` : ''}
      </div>
      {done.datasetId ? (
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 6 }}>
          <a href={tasksUrl + `#data/${encodeURIComponent(done.datasetId)}`} target="_blank" rel="noreferrer">{t('panel.viewData')}</a>
          <button
            style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
            onClick={() => void downloadCsv(done.datasetId!).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))}
          >{t('panel.done.downloadCsv')}</button>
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
  if (!table) throw new Error(t('panel.done.tableGone'));
  rows.sort((a, b) => b.collectedAt - a.collectedAt || (a.id ?? 0) - (b.id ?? 0));
  const url = URL.createObjectURL(new Blob([toCsv(table.columns, rows, csvDelimiter(language()))], { type: 'text/csv;charset=utf-8' }));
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
      return line(t(picking ? 'panel.status.picking' : 'panel.status.waiting', { n: run.stepCount }));
    case 'paused:detached':
      return <div style={{ marginTop: 16 }}><DetachedNotice run={run} /></div>;
    case 'paused:credits':
      return <div style={{ marginTop: 16 }}><OutOfCredits run={run} /></div>;
    case 'paused:licence':
      return <div style={{ marginTop: 16 }}><LicenceNeeded run={run} /></div>;
    case 'paused:auth':
      return <div style={{ marginTop: 16 }}><SignInNotice run={run} /></div>;
    case 'stopped:user':
      return line(t('panel.status.stopped', { n: run.stepCount }));
    case 'stopped:stuck':
      return line(t('panel.status.stuck'));
    case 'stopped:cap':
      return run.error ? line(errorText(run)) : null;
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
    const instruction = text.trim();
    if (!instruction || sending) return;
    setError(null);
    setSending(true);
    try {
      await send({ type: 'general:send', runId: run.id, text: instruction });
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
    ? `${t('panel.stepN', { n: run.stepCount })}  ${costLabel(run)}`
    : `${stepsLabel(run.stepCount)}  ${costLabel(run)}`;
  const prompt = t(waiting ? 'panel.composer.answer' : working ? 'panel.composer.changeCourse' : 'panel.composer.another');

  return (
    <div className="panel__footer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {usage.warn && !usage.over && (
        <div role="status" style={{ borderLeft: '2px solid var(--ink)', background: 'var(--wash)', padding: '10px 12px', fontSize: 12, lineHeight: 1.6 }}>
          {t('panel.composer.limitWarning', { used: limitTokens(usage.used), limit: limitTokens(usage.limit) })}
        </div>
      )}
      {error && <div className="alert">{error}</div>}
      <div style={{
        border: `1px solid ${waiting ? 'var(--ink)' : 'var(--rule)'}`,
        outline: waiting ? '2px solid var(--ink)' : undefined, outlineOffset: 2,
        borderRadius: 'var(--r-ctrl)', padding: '8px 10px', display: 'flex', alignItems: 'flex-end', gap: 8,
      }}>
        <label htmlFor="add" className="sr-only">{t(waiting ? 'panel.composer.answer' : 'panel.composer.add')}</label>
        <textarea
          id="add"
          rows={2}
          value={text}
          placeholder={prompt}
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
          <button className="btn btn--outline" style={{ height: 28, padding: '0 10px', flex: 'none' }} disabled={sending} onClick={() => void submit()}>{t('panel.composer.send')}</button>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          className={`toggle${collect ? ' toggle--on' : ''}`}
          aria-pressed={collect}
          aria-label={t(collect ? 'panel.collect.ariaOn' : 'panel.collect.ariaOff')}
          onClick={toggleCollect}
          style={{ border: 'none' }}
        ><span className="toggle__knob" /></button>
        <span>{t(collect ? 'panel.collect.on' : 'panel.collect.off')}</span>
        <InfoButton open={info} label={t('panel.collect.infoLabel')} onClick={() => setInfo(!info)} />
      </div>
      {info && <p className="meta" style={{ margin: 0, color: 'var(--ink-60)', lineHeight: 1.6 }}>{collectInfoGeneral()}</p>}
      {working ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn btn--solid" style={{ flex: 1 }} onClick={() => void send({ type: 'run:stop', runId: run.id })}>{t('panel.stop')}</button>
          <span className="mono meta" style={{ flex: 'none', whiteSpace: 'pre' }}>{meta}</span>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span className="mono meta" style={{ whiteSpace: 'pre' }}>{meta}</span>
          <button className="btn btn--solid" style={{ padding: '0 16px' }} disabled={sending} onClick={() => void submit()}>{t('panel.composer.send')}</button>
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
    const instruction = text.trim();
    if (!instruction || sending) return;
    setError(null);
    setSending(true);
    try {
      const out = await send<{ runId: string }>({ type: 'general:start', instruction, readOnly: run.readOnly, collect: run.collect === true });
      await send({ type: 'panel:watch', runId: out.runId });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="panel__footer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p style={{ margin: 0, color: 'var(--ink-60)' }}>{t('panel.archived.note')}</p>
      {error && <div className="alert">{error}</div>}
      <div style={{ border: '1px solid var(--rule)', borderRadius: 'var(--r-ctrl)', padding: '8px 10px' }}>
        <label htmlFor="new-conversation" className="sr-only">{t('panel.archived.newConversation')}</label>
        <textarea
          id="new-conversation"
          rows={2}
          value={text}
          placeholder={t('panel.archived.newConversation')}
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
        <span style={{ fontSize: 12, color: 'var(--ink-60)' }}>{t('panel.archived.sameSettings')}</span>
        <button className="btn btn--solid" style={{ padding: '0 16px', flex: 'none' }} disabled={sending} onClick={() => void start()}>{t('panel.archived.start')}</button>
      </div>
    </div>
  );
}

// Confirm gate (UI §9.3): inline in the ledger, role=alertdialog, names the
// literal element, a --paper rule (no red) + "This can't be undone.", outcome-named
// buttons, no timeout, no default action. Enforced in code — this UI only
// renders what loop.ts already decided.
function ConfirmGate({ gate }: { gate: Gate }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
  }, []);
  const resolve = (approved: boolean) => void send({ type: 'gate:resolve', gateId: gate.id, approved });

  return (
    <div className="gate" role="alertdialog" aria-label={t('panel.gate.title')} ref={ref}>
      <div className="gate__title">
        <span aria-hidden>⚠</span>
        <span>{t('panel.gate.title')}</span>
      </div>
      <div className="gate__detail">{gateDetailText(gate)}</div>
      <div className="gate__ref">{gate.ref}</div>
      {gate.irreversible && <div className="gate__detail" style={{ marginBottom: 0 }}>{t('panel.gate.irreversible')}</div>}
      <div className="gate__rule" />
      <div className="gate__actions">
        <button className="btn btn--outline" style={{ flex: 1 }} onClick={() => resolve(true)}>{gateApproveText(gate)}</button>
        {/* The loop always stores "Stop here"; anything else shows as stored. */}
        <button className="btn btn--ghost" style={{ flex: 1 }} onClick={() => resolve(false)}>{gate.stopLabel === 'Stop here' ? t('panel.gate.stop') : gate.stopLabel}</button>
      </div>
    </div>
  );
}

// The run is over, so what helps is a better description or another try.
function Stuck({ run, steps }: { run: Run; steps: Step[] }) {
  const task = useLiveQuery(() => db.tasks.get(run.taskId).then((found) => found ?? null), [run.taskId]);
  const { notice, again } = useRunAgain(run.taskId);
  const last = [...steps].reverse().find((s) => s.kind === 'failure');
  return (
    <>
      <Ledger steps={steps} activeN={run.stepCount} scroll />
      <div className="lead" style={{ margin: '14px 0' }}>{t('panel.stoppedAfter', { steps: stepsLabel(run.stepCount) })}</div>
      <div className="meta" style={{ marginBottom: 7 }}>{t('panel.stuck.tried')}</div>
      <div style={{ borderLeft: '2px solid var(--rule)', paddingLeft: 10, color: 'var(--ink-60)', lineHeight: 1.55, marginBottom: 16 }}>
        {last?.note != null ? noteText(last) : t('panel.stuck.triedDefault')}<br />
        {t('panel.stuck.retried')}
      </div>
      <div className="meta" style={{ marginBottom: 7 }}>{t('panel.stuck.help')}</div>
      <div style={{ lineHeight: 1.55, marginBottom: 18 }}>{t('panel.stuck.helpText')}</div>
      {notice && <div className="alert" style={{ marginBottom: 14 }}>{notice}</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
        {task && (
          <a className="btn btn--solid" style={{ textDecoration: 'none' }}
             href={chrome.runtime.getURL('tasks.html') + `#compose/${run.taskId}`} target="_blank" rel="noreferrer">{t('tasks.card.edit')}</a>
        )}
        {task && !task.draft && <button className="btn btn--outline" onClick={() => void again()}>{t('panel.complete.runAgain')}</button>}
        <button className="btn btn--ghost" onClick={() => window.close()}>{t('panel.done')}</button>
      </div>
    </>
  );
}

const noticeText = { color: 'var(--ink-60)', lineHeight: 1.55, margin: '0 0 16px' };

// The server refuses a run only with nothing left, so anything above zero is
// enough to carry on.
function OutOfCredits({ run }: { run: Run }) {
  const { loaded, mode, credits } = useBilling();
  if (!loaded) return null;
  if (mode !== 'hosted' || credits > 0) {
    return (
      <>
        <div className="lead" style={{ marginBottom: 12 }}>{t('panel.credits.readyTitle')}</div>
        <p style={{ ...noticeText, marginBottom: 0 }}>
          {mode === 'hosted' ? t('panel.credits.ready', { credits: creditsLabel(credits) }) : t('panel.credits.readyKey')}
        </p>
        <ResumeOrStop run={run} ready />
      </>
    );
  }
  return (
    <>
      <div className="lead" style={{ marginBottom: 12 }}>{t('panel.credits.title')}</div>
      <p style={noticeText}>{waitingText(run, 'panel.credits.body')}</p>
      <Buy product="credits" block />
      <p style={{ ...noticeText, margin: '16px 0 0', paddingTop: 14, borderTop: '1px solid var(--rule)' }}>
        {rich('panel.credits.ownKey', { link: (chunk) => <SettingsAnchor section="keys">{chunk}</SettingsAnchor> })}
      </p>
      <ResumeOrStop run={run} ready={false} />
    </>
  );
}

function LicenceNeeded({ run }: { run: Run }) {
  const { loaded, mode, licence } = useBilling();
  if (!loaded) return null;
  if (mode !== 'byok' || licence) {
    return (
      <>
        <div className="lead" style={{ marginBottom: 12 }}>{t('panel.credits.readyTitle')}</div>
        <p style={{ ...noticeText, marginBottom: 0 }}>{t(licence ? 'ui.buy.licensed' : 'panel.licence.readyCredits')}</p>
        <ResumeOrStop run={run} ready />
      </>
    );
  }
  return (
    <>
      <div className="lead" style={{ marginBottom: 12 }}>{t('panel.licence.title')}</div>
      <p style={noticeText}>{t('panel.licence.body')} {waitingText(run, 'panel.licence.waiting')}</p>
      <Buy product="licence" block />
      <ResumeOrStop run={run} ready={false} />
    </>
  );
}

function waitingText(run: Run, stopped: 'panel.credits.body' | 'panel.licence.waiting'): string {
  return run.stepCount === 0 ? t('panel.credits.notStarted') : t(stopped, { n: run.stepCount });
}

// Starts the automation again and shows the new run here, or says why not.
function useRunAgain(taskId: string) {
  const [notice, setNotice] = useState<string | null>(null);
  const again = async () => {
    setNotice(null);
    try {
      const out = await send<{ runId: string }>({ type: 'run:start', taskId });
      await send({ type: 'panel:watch', runId: out.runId });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : String(err));
    }
  };
  return { notice, again };
}

function Complete({ run }: { run: Run }) {
  const task = useLiveQuery(() => db.tasks.get(run.taskId).then((found) => found ?? null), [run.taskId]);
  const log = chrome.runtime.getURL('tasks.html') + `#automation/${run.taskId}/run/${run.id}`;
  const { notice, again } = useRunAgain(run.taskId);
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <span aria-hidden>✓</span>
        <span className="lead">{t('panel.done')}</span>
      </div>
      {run.outcome && <p style={{ lineHeight: 1.55, margin: '0 0 10px' }}>{outcomeText(run)}</p>}
      <div className="mono meta" style={{ color: 'var(--ink-60)', marginBottom: 14 }}>
        {stepsLabel(run.stepCount)} · {duration(run.startedAt, run.endedAt)} · {costLabel(run)}
      </div>
      {task?.draft && (
        <div className="alert" style={{ marginBottom: 14 }}>
          {t('panel.complete.notSaved')}
        </div>
      )}
      {run.collected && <NewRows run={run} />}
      {notice && <div className="alert" style={{ marginTop: 14 }}>{notice}</div>}
      {run.collected && task ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <a className="btn btn--solid" style={{ flex: 1, textDecoration: 'none' }}
             href={chrome.runtime.getURL('tasks.html') + `#automation/${run.taskId}/data`} target="_blank" rel="noreferrer">{t('panel.viewData')}</a>
          {!task.draft && <button className="btn btn--outline" onClick={() => void again()}>{t('panel.complete.runAgain')}</button>}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          {/* Deep link to THIS run on its automation's history page. */}
          <a className="btn btn--outline btn--block" style={{ textDecoration: 'none' }}
             href={log} target="_blank" rel="noreferrer">{t('panel.complete.fullLog')}</a>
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
        <span className="lead">{t('panel.blocked.title')}</span>
      </div>
      <p style={{ lineHeight: 1.55, margin: '0 0 12px' }}>
        {rich(general ? 'panel.blocked.general' : 'panel.blocked.automation', {
          host: (chunk) => <span className="mono" style={{ fontSize: 12 }}>{chunk}</span>,
        }, { host })}
      </p>
      <p style={{ color: 'var(--ink-60)', lineHeight: 1.55, margin: '0 0 18px' }}>
        {t(general ? 'panel.blocked.revokeGeneral' : 'panel.blocked.revoke')}
      </p>
      <button
        className="btn btn--solid btn--block"
        style={{ marginBottom: general ? 8 : 20 }}
        onClick={() => {
          void send<{ granted: boolean }>({ type: 'permissions:request', origin }).then((r) => {
            if (r.granted) void send({ type: 'run:resume', runId: run.id });
          });
        }}
      >{t('panel.blocked.grant')}</button>
      {general && (
        <button
          className="btn btn--ghost btn--block"
          style={{ marginBottom: 20 }}
          onClick={() => void send({ type: 'run:stop', runId: run.id })}
        >{t('panel.blocked.notNow')}</button>
      )}
      {granted.length > 0 && (
        <>
          <div className="meta" style={{ paddingTop: 14, borderTop: '1px solid var(--rule)', marginBottom: 8 }}>{t('panel.blocked.granted')}</div>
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
                onClick={() => void send({ type: 'run:stop', runId: run.id })}>{t('panel.stop')}</button>
        <span className="mono meta">
          {run.stepCount === 0 ? t('panel.footer.notStarted') : t('panel.footer.progress', { n: run.stepCount, max: run.maxSteps, cost: costLabel(run) })}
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
  const billing = useBilling();
  const { mode } = billing;
  if (!billing.loaded) return null;

  if (mode === 'byok') {
    return (
      <div className="meter__label">
        {t('panel.meter.byok', { tokens: formatNumber(Math.round((meter?.byokTokens ?? 0) / 1000)), usd: formatUsdFixed(meter?.byokCostUsd ?? 0) })}<br />{t('panel.meter.yourKey')}
      </div>
    );
  }
  if (mode === 'mock') {
    return <div className="meter__label">{t('panel.meter.mock')}<br />{t('panel.meter.nothingSpent')}</div>;
  }
  const subline = creditSubline(billing, meter);
  return (
    <>
      <div className="meter__track">
        <div className="meter__fill" style={{ width: `${meterFraction(billing) * 100}%` }} />
      </div>
      <div className="meter__label">
        {creditHeadline(billing)}{subline && <><br />{subline}</>}
      </div>
    </>
  );
}

function stepsLabel(n: number): string {
  return tn('count.steps', n);
}

function readOnlyText(run: Run): string {
  return t(run.readOnly ? 'panel.readOnlyOn' : 'panel.readOnlyOff');
}

function SettingsLink() {
  return (
    <a
      href={chrome.runtime.getURL('options.html')}
      target="_blank"
      rel="noreferrer"
      aria-label={t('panel.settings')}
      style={{ color: 'var(--ink-60)', textDecoration: 'none', fontSize: 16 }}
    >⚙</a>
  );
}
