// One automation and every run it has had (approved canvas: "Automation
// detail with its runs"). Its setup, four summary figures, a runs table that
// also lists scheduled runs that never happened, and the selected run's
// details beside its steps. Read-only: re-running starts a new run. An
// automation that collects data gets Runs | Data tabs (approved canvas:
// "Automation page, Data tab").
import { useMemo, useState } from 'react';
import {
  db, useLiveQuery, useRunSteps,
  dayMonth, duration, scheduleLabel, shortWhen, clockTime,
} from '../../src/ui/shared';
import { Ledger } from '../../src/ui/Ledger';
import { DataTable, useDataset } from '../../src/ui/DataTable';
import { startAutomation, watchRun } from '../../src/ui/panel';
import { send } from '../../src/shared/messages';
import { displayOrigin } from '../../src/shared/origins';
import { latestPath } from '../../src/memory/paths';
import {
  costLabel, formatCredits, formatTokens, formatUsd, isLive, outcomeLabel, stepsLabel, stepStats, summarizeRuns, wasReplayed,
} from '../../src/shared/run-stats';
import type { AuditEvent, Run, Step, Task } from '../../src/shared/types';
import { formatNumber, t, tn } from '../../src/i18n/core';
import { errorText, missedReasonText, noteText, outcomeText } from '../../src/i18n/log';

type Filter = 'all' | 'completed' | 'stopped' | 'missed';

type TableRow =
  | { kind: 'run'; at: number; run: Run }
  | { kind: 'missed'; at: number; id: number; reason: string };

const pad = (n: number) => String(n).padStart(2, '0');

export function AutomationDetail({
  taskId, selectedRunId, tab = 'runs',
}: { taskId: string; selectedRunId?: string; tab?: 'runs' | 'data' }) {
  const task = useLiveQuery(() => db.tasks.get(taskId).then((t) => t ?? null), [taskId]);
  const runs = useLiveQuery(
    () => db.runs.where('taskId').equals(taskId).toArray().then((rs) => rs.sort((a, b) => b.startedAt - a.startedAt)),
    [taskId],
  );
  const missed = useLiveQuery(
    () => db.audit.where('taskId').equals(taskId).filter((e) => e.type === 'schedule:missed').toArray(),
    [taskId],
  );
  const path = useLiveQuery(
    async () => (task ? latestPath(await db.pageMemory.toArray(), task) : null),
    [task?.id, task?.title],
  );
  const [filter, setFilter] = useState<Filter>('all');
  const [notice, setNotice] = useState<string | null>(null);
  const table = useDataset(task?.collect?.datasetId);

  const rows = useMemo(() => tableRows(runs ?? [], missed ?? [], filter), [runs, missed, filter]);

  if (task === undefined || runs === undefined) return null; // loading
  if (task === null) {
    return (
      <>
        <a href="#" style={backLink}>{t('tasks.detail.back')}</a>
        <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 16 }}>{t('tasks.detail.gone')}</p>
      </>
    );
  }

  const live = runs.find(isLive);
  const selected = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  const summary = summarizeRuns(runs);

  const run = async (setup?: boolean) => {
    setNotice(null);
    const refusal = await startAutomation(task, await db.runs.toArray(), { setup });
    if (refusal) setNotice(refusal);
  };
  const tabs = task.collect != null;
  const showData = tabs && tab === 'data';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <a href="#" style={backLink}>{t('tasks.detail.back')}</a>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
          <h1 className="h3" style={{ flex: '1 1 420px', lineHeight: 1.4 }}>{task.title}</h1>
          <div style={{ display: 'flex', gap: 8, flex: 'none' }}>
            <a className="btn btn--outline" href={`#compose/${task.id}`} style={{ textDecoration: 'none' }}>{t('tasks.detail.edit')}</a>
            {live
              ? <button className="btn btn--solid" onClick={() => void watchRun(live.id)}>{t('tasks.detail.watch')}</button>
              : <button className="btn btn--solid" onClick={() => void run()}>{t('tasks.detail.run')}</button>}
          </div>
        </div>
        {notice && <div className="alert">{notice}</div>}
      </div>

      <Setup task={task} path={path ?? null} onRelearn={live ? undefined : () => void run(true)} />

      {tabs && (
        <div role="tablist" aria-label={t('tasks.detail.views')} style={{ display: 'flex', gap: 24, borderBottom: '1px solid var(--rule)', marginBottom: -16 }}>
          <Tab href={`#automation/${task.id}`} selected={!showData} label={t('tasks.detail.runsTab')} count={formatNumber(runs.length)} />
          <Tab href={`#automation/${task.id}/data`} selected={showData} label={t('tasks.detail.dataTab')} count={tn('count.rows', table?.rowCount ?? 0)} />
        </div>
      )}

      {showData ? (
        table
          ? <DataTable dataset={table} title={task.title} />
          : <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>{t('tasks.detail.noData')}</p>
      ) : runs.length === 0 && (missed ?? []).length === 0 ? (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
          {t('tasks.detail.noRuns')}
        </p>
      ) : (
        <>
          <Figures runs={runs} summary={summary} />
          <RunsTable
            taskId={task.id}
            rows={rows}
            selectedId={selected?.id}
            filter={filter}
            setFilter={setFilter}
            scheduled={task.schedule != null || (missed ?? []).length > 0}
          />
          {selected && <RunDetails run={selected} />}
        </>
      )}
    </div>
  );
}

const backLink: React.CSSProperties = { color: 'var(--ink-60)', textDecoration: 'none', alignSelf: 'flex-start' };

function Tab({ href, selected, label, count }: { href: string; selected: boolean; label: string; count: string }) {
  return (
    <a
      role="tab"
      aria-selected={selected}
      href={href}
      style={{
        borderBottom: `2px solid ${selected ? 'var(--ink)' : 'transparent'}`, padding: '0 0 9px',
        color: selected ? 'var(--ink)' : 'var(--ink-60)', textDecoration: 'none',
        fontSize: 'var(--fs-lead)', fontWeight: 500,
      }}
    >{label} <span className="mono" style={{ fontSize: 12 }}>{count}</span></a>
  );
}

function tableRows(runs: Run[], missed: AuditEvent[], filter: Filter): TableRow[] {
  const all: TableRow[] = [
    ...runs.map((run): TableRow => ({ kind: 'run', at: run.startedAt, run })),
    ...missed.map((e): TableRow => ({
      kind: 'missed', id: e.id ?? e.ts,
      at: typeof e.meta?.scheduledFor === 'number' ? e.meta.scheduledFor : e.ts,
      reason: e.summary,
    })),
  ].sort((a, b) => b.at - a.at);
  return all.filter((row) => {
    if (filter === 'all') return true;
    if (filter === 'missed') return row.kind === 'missed';
    if (row.kind !== 'run') return false;
    if (filter === 'completed') return row.run.state === 'complete';
    return row.run.state.startsWith('stopped:');
  });
}

// ------------------------------------------------------------- setup ---

function Setup({
  task, path, onRelearn,
}: { task: Task; path: { savedAt: number; steps: number } | null; onRelearn?: () => void }) {
  const extras = task.extraSites ?? [];
  const sched = scheduleLabel(task);
  const columns = task.collect?.recipe?.fields.filter((f) => !f.hidden).length ?? 0;
  const pairs: Array<[string, React.ReactNode]> = [
    [t('tasks.detail.startsOn'), <span className="mono" style={{ fontSize: 12 }}>{displayOrigin(task.site)}</span>],
    [t('tasks.detail.alsoAllowed'), extras.length === 0 ? t('tasks.detail.none') : <span className="mono" style={{ fontSize: 12 }}>{extras.map(displayOrigin).join(', ')}</span>],
    [t('tasks.detail.readOnly'), task.readOnly ? t('tasks.detail.on') : t('tasks.detail.off')],
    [t('tasks.detail.maxSteps'), <span className="mono" style={{ fontSize: 12 }}>{task.maxSteps}</span>],
    [t('tasks.detail.schedule'), task.schedule == null ? t('tasks.detail.manual') : sched],
  ];
  if (task.collect) {
    pairs.push([t('tasks.detail.collect'), !task.collect.enabled ? t('tasks.detail.collectOff') : (
      <span style={{ display: 'flex', gap: 12, alignItems: 'baseline', justifyContent: 'flex-end' }}>
        <span>{tn('tasks.detail.columns', columns)}</span>
        {onRelearn && (
          <button
            style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
            title={t('tasks.detail.relearnTitle')}
            onClick={onRelearn}
          >{t('tasks.detail.relearn')}</button>
        )}
      </span>
    )]);
  }
  pairs.push([t('tasks.detail.path'), path ? (
    <span style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
      <span>{t('tasks.detail.pathFrom', { date: dayMonth(path.savedAt), time: clockTime(path.savedAt).slice(0, 5) })}</span>
      <button
        className="btn--danger"
        style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }}
        title={t('tasks.detail.forgetTitle')}
        onClick={() => void send({ type: 'memory:forget', taskId: task.id })}
      >{t('tasks.detail.forget')}</button>
    </span>
  ) : t('tasks.detail.noneYet')]);
  return (
    <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 32 }}>
      {/* The last row closes with a rule; with an odd count, so does the
          cell above-right of it, which has nothing under it. */}
      {pairs.map(([term, value], i) => <Pair key={term} term={term} last={i >= pairs.length - 2}>{value}</Pair>)}
    </dl>
  );
}

function Pair({ term, children, last }: { term: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, padding: '10px 0',
      borderTop: '1px solid var(--rule)', borderBottom: last ? '1px solid var(--rule)' : undefined,
    }}>
      <dt style={{ color: 'var(--ink-60)' }}>{term}</dt>
      <dd style={{ margin: 0, textAlign: 'right' }}>{children}</dd>
    </div>
  );
}

// ----------------------------------------------------------- figures ---

function Figures({ runs, summary }: { runs: Run[]; summary: ReturnType<typeof summarizeRuns> }) {
  const first = runs[runs.length - 1];
  const billing = runs.find((r) => r.billing)?.billing;
  let cost = '—';
  let costTerm = t('tasks.detail.typicalCost');
  if (summary.completed > 0) {
    if (billing === 'byok') {
      cost = `${formatTokens(summary.medianTokens ?? 0)}  ${formatUsd(summary.medianUsd ?? 0)}`;
      costTerm = t('tasks.detail.typicalCostByok');
    } else if (billing === 'mock') {
      cost = t('count.tokens', { n: formatTokens(summary.medianTokens ?? 0) });
      costTerm = t('tasks.detail.typicalCostMock');
    } else {
      cost = formatCredits(summary.medianCredits ?? 0);
      costTerm = t('tasks.detail.typicalCostCredits');
    }
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 24 }}>
      <Figure value={formatNumber(summary.total)} term={first ? t('tasks.detail.runsSince', { date: dayMonth(first.startedAt) }) : t('tasks.detail.runs')} />
      <Figure value={t('tasks.detail.completedOf', { n: formatNumber(summary.completed), total: formatNumber(summary.finished) })} term={t('tasks.detail.finishedCompleted')} />
      <Figure value={summary.medianDurationMs != null ? duration(0, summary.medianDurationMs) : '—'} term={t('tasks.detail.typicalTime')} />
      <Figure value={cost} term={costTerm} />
    </div>
  );
}

function Figure({ value, term }: { value: string; term: string }) {
  return (
    <div>
      <div className="mono" style={{ fontSize: 15, whiteSpace: 'pre' }}>{value}</div>
      <div className="meta" style={{ color: 'var(--ink-60)' }}>{term}</div>
    </div>
  );
}

// -------------------------------------------------------------- table ---

function RunsTable({
  taskId, rows, selectedId, filter, setFilter, scheduled,
}: {
  taskId: string;
  rows: TableRow[];
  selectedId?: string;
  filter: Filter;
  setFilter: (f: Filter) => void;
  scheduled: boolean;
}) {
  const th: React.CSSProperties = {
    fontSize: 11, fontWeight: 400, color: 'var(--ink-60)', textAlign: 'left',
    padding: '10px 8px', borderTop: '1px solid var(--rule)', borderBottom: '1px solid var(--rule)',
  };
  return (
    <section aria-labelledby="h-runs" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h2 id="h-runs" className="lead">{t('tasks.runs.title')}</h2>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
          {t('tasks.runs.show')}
          <select className="input" style={{ height: 30 }} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            <option value="all">{t('tasks.runs.allOutcomes')}</option>
            <option value="completed">{t('tasks.runs.completed')}</option>
            <option value="stopped">{t('tasks.runs.stopped')}</option>
            {scheduled && <option value="missed">{t('tasks.runs.didntRun')}</option>}
          </select>
        </label>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 720, borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...th, width: '20%' }}>{t('tasks.runs.outcome')}</th>
              <th scope="col" style={{ ...th, width: '16%' }}>{t('tasks.runs.started')}</th>
              <th scope="col" style={{ ...th, width: '9%' }}>{t('tasks.runs.trigger')}</th>
              <th scope="col" style={{ ...th, width: '9%' }}>{t('tasks.runs.steps')}</th>
              <th scope="col" style={{ ...th, width: '9%' }}>{t('tasks.runs.time')}</th>
              <th scope="col" style={{ ...th, width: '14%' }}>{t('tasks.runs.cost')}</th>
              <th scope="col" style={{ ...th, width: '23%' }}>{t('tasks.runs.result')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={7} style={{ padding: '12px 8px', color: 'var(--ink-60)' }}>{t('tasks.runs.noMatch')}</td></tr>
            )}
            {rows.map((row) => row.kind === 'missed'
              ? <MissedRow key={`m${row.id}`} at={row.at} reason={row.reason} />
              : <RunRow key={row.run.id} taskId={taskId} run={row.run} selected={row.run.id === selectedId} />)}
          </tbody>
        </table>
      </div>
      {scheduled && (
        <p className="meta" style={{ margin: 0, color: 'var(--ink-60)' }}>
          {t('tasks.runs.missedNote')}
        </p>
      )}
    </section>
  );
}

function cell(selected: boolean, extra: React.CSSProperties = {}): React.CSSProperties {
  return {
    padding: '10px 8px', borderBottom: '1px solid var(--rule)', verticalAlign: 'top',
    background: selected ? 'var(--wash)' : undefined, ...extra,
  };
}

function RunRow({ taskId, run, selected }: { taskId: string; run: Run; selected: boolean }) {
  const href = `#automation/${taskId}/run/${run.id}`;
  const live = isLive(run);
  const mono = { fontFamily: 'var(--font-data)', fontSize: 12 };
  return (
    <tr onClick={() => { location.hash = href; }} style={{ cursor: 'pointer' }}>
      <td style={cell(selected, selected ? { boxShadow: 'inset 2px 0 0 var(--ink)' } : {})}>
        <a href={href} aria-current={selected ? 'true' : undefined} style={{ color: 'inherit', textDecoration: 'none' }}>
          {live ? t('tasks.runs.running') : outcomeLabel(run)}
        </a>
      </td>
      <td style={cell(selected, mono)}>{shortWhen(run.startedAt)}</td>
      <td style={cell(selected, { color: 'var(--ink-60)' })}>{run.scheduled ? t('tasks.runs.scheduled') : t('tasks.runs.manual')}</td>
      <td style={cell(selected, mono)}>{stepsLabel(run)}</td>
      <td style={cell(selected, mono)}>{duration(run.startedAt, run.endedAt)}</td>
      <td style={cell(selected, mono)}>{costLabel(run)}</td>
      <td style={cell(selected)}>
        {live
          ? <a href="#" onClick={(e) => { e.preventDefault(); e.stopPropagation(); void watchRun(run.id); }}>{t('tasks.runs.watch')}</a>
          : resultText(run)}
      </td>
    </tr>
  );
}

function resultText(run: Run): string {
  if (run.state === 'complete') {
    const outcome = outcomeText(run) || t('tasks.runs.done');
    return wasReplayed(run) ? t('tasks.runs.noModelCalls', { outcome }) : outcome;
  }
  if (run.state === 'stopped:user') return '';
  return run.error && !run.error.startsWith('no-access:') ? errorText(run) : '';
}

function MissedRow({ at, reason }: { at: number; reason: string }) {
  const mono = { fontFamily: 'var(--font-data)', fontSize: 12 };
  return (
    <tr>
      <td style={cell(false)}>{t('tasks.runs.didntRun')}</td>
      <td style={cell(false, mono)}>{shortWhen(at)}</td>
      <td style={cell(false, { color: 'var(--ink-60)' })}>{t('tasks.runs.scheduled')}</td>
      <td style={cell(false, mono)}>—</td>
      <td style={cell(false, mono)}>—</td>
      <td style={cell(false, mono)}>—</td>
      <td style={cell(false)}>{missedReasonText(reason)}</td>
    </tr>
  );
}

// -------------------------------------------------------- run details ---

function RunDetails({ run }: { run: Run }) {
  const steps = useRunSteps(run.id) ?? [];
  const gates = useLiveQuery(() => db.gates.where('runId').equals(run.id).toArray(), [run.id]) ?? [];
  const stats = stepStats(steps, gates);
  return (
    <section aria-labelledby="h-run" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2 id="h-run" className="lead">{t('tasks.run.title', { date: dayMonth(run.startedAt), time: clockTime(run.startedAt).slice(0, 5) })}</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
        <dl style={{ margin: 0, flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <Detail term={t('tasks.run.result')}>{isLive(run) ? outcomeLabel(run) : (resultText(run) || outcomeLabel(run))}</Detail>
          <Detail term={t('tasks.run.files')}>
            {run.files && run.files.length > 0
              ? <span className="mono" style={{ fontSize: 12 }}>{run.files.join(', ')}</span>
              : t('tasks.run.none')}
          </Detail>
          <Detail term={t('tasks.run.approvals')}>{approvalsText(stats)}</Detail>
          <Detail term={t('tasks.run.sites')}>
            {run.sitesVisited && run.sitesVisited.length > 0
              ? <span className="mono" style={{ fontSize: 12 }}>{run.sitesVisited.map(displayOrigin).join(', ')}</span>
              : t('tasks.run.notRecorded')}
          </Detail>
          <Detail term={t('tasks.run.way')}>{wayText(steps, run)}</Detail>
          <Detail term={t('tasks.run.retries')}>{firstOf(steps, 'Retried', stats.retries)}</Detail>
          {stats.blocked > 0 && <Detail term={t('tasks.run.blocked')}>{firstOf(steps, 'Blocked', stats.blocked)}</Detail>}
          <Detail term={t('tasks.run.model')}>{modelText(run)}</Detail>
          <Detail term={t('tasks.run.guardrails')} last>{guardrailsText(run)}</Detail>
        </dl>
        <div style={{ flex: '1 1 340px', minWidth: 0 }}>
          <Ledger steps={steps} compact />
        </div>
      </div>
    </section>
  );
}

function Detail({ term, children, last }: { term: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div style={{ padding: '9px 0', borderTop: '1px solid var(--rule)', borderBottom: last ? '1px solid var(--rule)' : undefined }}>
      <dt className="meta" style={{ color: 'var(--ink-60)' }}>{term}</dt>
      <dd style={{ margin: '2px 0 0' }}>{children}</dd>
    </div>
  );
}

function approvalsText(s: ReturnType<typeof stepStats>): string {
  if (s.approvalsAsked === 0) return t('tasks.run.noneNeeded');
  const parts = [tn('tasks.run.asked', s.approvalsAsked)];
  if (s.approvalsGiven > 0) parts.push(tn('tasks.run.approved', s.approvalsGiven));
  if (s.approvalsRefused > 0) parts.push(tn('tasks.run.refused', s.approvalsRefused));
  return parts.join(', ');
}

function wayText(steps: Step[], run: Run): string {
  const actions = steps.filter((s) => s.kind === 'action');
  if (actions.length === 0) {
    // Collect data: the saved columns matched the start page straight away.
    if (!run.collected || run.setup) return t('tasks.run.noSteps');
    return (run.tokens ?? 0) === 0 ? t('tasks.run.collectedSaved') : t('tasks.run.collectedRematched');
  }
  const replayed = actions.filter((s) => s.tier === 1).length;
  const screenshot = actions.filter((s) => s.tier >= 3).length;
  const list = actions.length - replayed - screenshot;
  const parts: string[] = [];
  if (list > 0) parts.push(tn('tasks.run.fromList', list));
  if (screenshot > 0) parts.push(tn('tasks.run.fromScreenshot', screenshot));
  if (replayed > 0) parts.push(tn('tasks.run.replayed', replayed));
  return `${tn('count.steps', actions.length)}: ${parts.join(', ')}`;
}

function firstOf(steps: Step[], verb: string, count: number): string {
  if (count === 0) return t('tasks.run.none');
  const first = steps.find((s) => s.kind === 'failure' && s.verb === verb);
  const where = first && first.n > 0 ? `, ${t('tasks.run.firstAt', { step: pad(first.n) })}` : '';
  const note = first ? noteText(first) : '';
  const why = note ? `: ${note}` : '';
  return `${formatNumber(count)}${where}${why}`;
}

const EFFORT_KEYS = { low: 'options.models.effortLow', medium: 'options.models.effortMedium', high: 'options.models.effortHigh' } as const;

function effortText(effort: string): string {
  return effort in EFFORT_KEYS ? t(EFFORT_KEYS[effort as keyof typeof EFFORT_KEYS]) : effort;
}

function modelText(run: Run): React.ReactNode {
  if (!run.model) return t('tasks.run.notRecorded');
  const billing = run.billing === 'byok' ? t('tasks.run.byok')
    : run.billing === 'hosted' ? t('tasks.run.hosted')
      : run.billing === 'mock' ? t('tasks.run.mock') : '';
  return (
    <>
      <span className="mono" style={{ fontSize: 12 }}>{run.model}</span>
      {run.effort && run.effort !== 'off' ? `, ${t('tasks.run.effort', { effort: effortText(run.effort) })}` : ''}
      {billing ? `, ${billing}` : ''}
    </>
  );
}

function guardrailsText(run: Run): string {
  const state = (on: boolean) => t(on ? 'tasks.on' : 'tasks.off');
  const parts = [
    t('tasks.run.gReadOnly', { state: state(run.readOnly) }),
    run.maxSteps > 0 ? tn('tasks.run.gMaxSteps', run.maxSteps) : t('tasks.run.gNoLimit'),
  ];
  const g = run.guardrails;
  if (g) {
    parts.push(t('tasks.run.gNewTabs', { state: state(g.allowNewTabs) }));
    parts.push(t(g.allowOffOrigin ? 'tasks.run.gOtherAllowed' : 'tasks.run.gOtherBlocked'));
    if (g.maxCredits != null) parts.push(tn('tasks.run.gMaxCredits', g.maxCredits));
  }
  return parts.join(', ');
}
