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
  costLabel, formatTokens, formatUsd, isLive, outcomeLabel, stepsLabel, stepStats, summarizeRuns, wasReplayed,
} from '../../src/shared/run-stats';
import type { AuditEvent, Run, Step, Task } from '../../src/shared/types';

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
        <a href="#" style={backLink}>&larr; Automations</a>
        <p className="prose" style={{ color: 'var(--ink-60)', marginTop: 16 }}>This automation no longer exists.</p>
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
        <a href="#" style={backLink}>&larr; Automations</a>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
          <h1 className="h3" style={{ flex: '1 1 420px', lineHeight: 1.4 }}>{task.title}</h1>
          <div style={{ display: 'flex', gap: 8, flex: 'none' }}>
            <a className="btn btn--outline" href={`#compose/${task.id}`} style={{ textDecoration: 'none' }}>Edit</a>
            {live
              ? <button className="btn btn--solid" onClick={() => void watchRun(live.id)}>Watch</button>
              : <button className="btn btn--solid" onClick={() => void run()}>Run</button>}
          </div>
        </div>
        {notice && <div className="alert">{notice}</div>}
      </div>

      <Setup task={task} path={path ?? null} onRelearn={live ? undefined : () => void run(true)} />

      {tabs && (
        <div role="tablist" aria-label="Automation views" style={{ display: 'flex', gap: 24, borderBottom: '1px solid var(--rule)', marginBottom: -16 }}>
          <Tab href={`#automation/${task.id}`} selected={!showData} label="Runs" count={String(runs.length)} />
          <Tab href={`#automation/${task.id}/data`} selected={showData} label="Data" count={`${table?.rowCount ?? 0} ${table?.rowCount === 1 ? 'row' : 'rows'}`} />
        </div>
      )}

      {showData ? (
        table
          ? <DataTable dataset={table} title={task.title} />
          : <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>Nothing collected yet. Run it and the table shows up here.</p>
      ) : runs.length === 0 && (missed ?? []).length === 0 ? (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
          No runs yet. Run it once and its history shows up here.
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
    ['Starts on', <span className="mono" style={{ fontSize: 12 }}>{displayOrigin(task.site)}</span>],
    ['Also allowed', extras.length === 0 ? 'None' : <span className="mono" style={{ fontSize: 12 }}>{extras.map(displayOrigin).join(', ')}</span>],
    ['Read only', task.readOnly ? 'On' : 'Off'],
    ['Max steps', <span className="mono" style={{ fontSize: 12 }}>{task.maxSteps}</span>],
    ['Schedule', sched === 'manual' ? 'Manual' : sched],
  ];
  if (task.collect) {
    pairs.push(['Collect data', !task.collect.enabled ? 'Off, rows kept' : (
      <span style={{ display: 'flex', gap: 12, alignItems: 'baseline', justifyContent: 'flex-end' }}>
        <span>{columns === 1 ? '1 column' : `${columns} columns`}</span>
        {onRelearn && (
          <button
            style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
            title="Run it once to find the items again and confirm the columns"
            onClick={onRelearn}
          >Re-learn the page</button>
        )}
      </span>
    )]);
  }
  pairs.push(['Remembered path', path ? (
    <span style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}>
      <span>From {dayMonth(path.savedAt)}, {clockTime(path.savedAt).slice(0, 5)}</span>
      <button
        className="btn--danger"
        style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }}
        title="The next run works the page out again and remembers the new path"
        onClick={() => void send({ type: 'memory:forget', taskId: task.id })}
      >Forget</button>
    </span>
  ) : 'None yet']);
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
  let costTerm = 'typical cost';
  if (summary.completed > 0) {
    if (billing === 'byok') {
      cost = `${formatTokens(summary.medianTokens ?? 0)}  ${formatUsd(summary.medianUsd ?? 0)}`;
      costTerm = 'typical cost, tokens and dollars';
    } else if (billing === 'mock') {
      cost = `${formatTokens(summary.medianTokens ?? 0)} tokens`;
      costTerm = 'typical cost, mock provider';
    } else {
      cost = `${Math.round(summary.medianCredits ?? 0).toLocaleString('en-US')}`;
      costTerm = 'typical cost, credits';
    }
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 24 }}>
      <Figure value={String(summary.total)} term={first ? `runs since ${dayMonth(first.startedAt)}` : 'runs'} />
      <Figure value={`${summary.completed} of ${summary.finished}`} term="finished runs completed" />
      <Figure value={summary.medianDurationMs != null ? duration(0, summary.medianDurationMs) : '—'} term="typical time" />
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
        <h2 id="h-runs" className="lead">Runs</h2>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
          Show
          <select className="input" style={{ height: 30 }} value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            <option value="all">All outcomes</option>
            <option value="completed">Completed</option>
            <option value="stopped">Stopped</option>
            {scheduled && <option value="missed">Didn&rsquo;t run</option>}
          </select>
        </label>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 720, borderCollapse: 'separate', borderSpacing: 0 }}>
          <thead>
            <tr>
              <th scope="col" style={{ ...th, width: '20%' }}>Outcome</th>
              <th scope="col" style={{ ...th, width: '16%' }}>Started</th>
              <th scope="col" style={{ ...th, width: '9%' }}>Trigger</th>
              <th scope="col" style={{ ...th, width: '9%' }}>Steps</th>
              <th scope="col" style={{ ...th, width: '9%' }}>Time</th>
              <th scope="col" style={{ ...th, width: '14%' }}>Cost</th>
              <th scope="col" style={{ ...th, width: '23%' }}>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={7} style={{ padding: '12px 8px', color: 'var(--ink-60)' }}>No runs match that filter.</td></tr>
            )}
            {rows.map((row) => row.kind === 'missed'
              ? <MissedRow key={`m${row.id}`} at={row.at} reason={row.reason} />
              : <RunRow key={row.run.id} taskId={taskId} run={row.run} selected={row.run.id === selectedId} />)}
          </tbody>
        </table>
      </div>
      {scheduled && (
        <p className="meta" style={{ margin: 0, color: 'var(--ink-60)' }}>
          Scheduled runs that didn&rsquo;t happen are listed too, with the reason.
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
          {live ? 'Running' : outcomeLabel(run)}
        </a>
      </td>
      <td style={cell(selected, mono)}>{shortWhen(run.startedAt)}</td>
      <td style={cell(selected, { color: 'var(--ink-60)' })}>{run.scheduled ? 'scheduled' : 'manual'}</td>
      <td style={cell(selected, mono)}>{stepsLabel(run)}</td>
      <td style={cell(selected, mono)}>{duration(run.startedAt, run.endedAt)}</td>
      <td style={cell(selected, mono)}>{costLabel(run)}</td>
      <td style={cell(selected)}>
        {live
          ? <a href="#" onClick={(e) => { e.preventDefault(); e.stopPropagation(); void watchRun(run.id); }}>Watch</a>
          : resultText(run)}
      </td>
    </tr>
  );
}

function resultText(run: Run): string {
  if (run.state === 'complete') {
    const outcome = run.outcome ?? 'Done';
    return wasReplayed(run) ? `${outcome}, no model calls` : outcome;
  }
  if (run.state === 'stopped:user') return '';
  return run.error && !run.error.startsWith('no-access:') ? run.error : '';
}

function MissedRow({ at, reason }: { at: number; reason: string }) {
  const mono = { fontFamily: 'var(--font-data)', fontSize: 12 };
  return (
    <tr>
      <td style={cell(false)}>Didn&rsquo;t run</td>
      <td style={cell(false, mono)}>{shortWhen(at)}</td>
      <td style={cell(false, { color: 'var(--ink-60)' })}>scheduled</td>
      <td style={cell(false, mono)}>—</td>
      <td style={cell(false, mono)}>—</td>
      <td style={cell(false, mono)}>—</td>
      <td style={cell(false)}>{reason}</td>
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
      <h2 id="h-run" className="lead">Run on {dayMonth(run.startedAt)}, {clockTime(run.startedAt).slice(0, 5)}</h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32 }}>
        <dl style={{ margin: 0, flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <Detail term="Result">{isLive(run) ? outcomeLabel(run) : (resultText(run) || outcomeLabel(run))}</Detail>
          <Detail term="Files produced">
            {run.files && run.files.length > 0
              ? <span className="mono" style={{ fontSize: 12 }}>{run.files.join(', ')}</span>
              : 'None'}
          </Detail>
          <Detail term="Approvals">{approvalsText(stats)}</Detail>
          <Detail term="Sites visited">
            {run.sitesVisited && run.sitesVisited.length > 0
              ? <span className="mono" style={{ fontSize: 12 }}>{run.sitesVisited.map(displayOrigin).join(', ')}</span>
              : 'Not recorded'}
          </Detail>
          <Detail term="How it found its way">{wayText(steps, run)}</Detail>
          <Detail term="Retries">{firstOf(steps, 'Retried', stats.retries)}</Detail>
          {stats.blocked > 0 && <Detail term="Blocked">{firstOf(steps, 'Blocked', stats.blocked)}</Detail>}
          <Detail term="Model and billing">{modelText(run)}</Detail>
          <Detail term="Guardrails then" last>{guardrailsText(run)}</Detail>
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
  if (s.approvalsAsked === 0) return 'None needed';
  const parts = [`${s.approvalsAsked} asked`];
  if (s.approvalsGiven > 0) parts.push(`${s.approvalsGiven} approved`);
  if (s.approvalsRefused > 0) parts.push(`${s.approvalsRefused} refused`);
  return parts.join(', ');
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function wayText(steps: Step[], run: Run): string {
  const actions = steps.filter((s) => s.kind === 'action');
  if (actions.length === 0) {
    // Collect data: the saved columns matched the start page straight away.
    if (!run.collected || run.setup) return 'No steps taken';
    return (run.tokens ?? 0) === 0 ? 'Collected with the saved columns, no model calls' : 'Collected after re-matching the columns';
  }
  const replayed = actions.filter((s) => s.tier === 1).length;
  const screenshot = actions.filter((s) => s.tier >= 3).length;
  const list = actions.length - replayed - screenshot;
  const parts: string[] = [];
  if (list > 0) parts.push(`${list} from the page's element list`);
  if (screenshot > 0) parts.push(`${screenshot} from a screenshot`);
  if (replayed > 0) parts.push(`${replayed} replayed from memory`);
  return `${plural(actions.length, 'step', 'steps')}: ${parts.join(', ')}`;
}

function firstOf(steps: Step[], verb: string, count: number): string {
  if (count === 0) return 'None';
  const first = steps.find((s) => s.kind === 'failure' && s.verb === verb);
  const where = first && first.n > 0 ? `, first at step ${pad(first.n)}` : '';
  const why = first?.note ? `: ${first.note}` : '';
  return `${count}${where}${why}`;
}

function modelText(run: Run): React.ReactNode {
  if (!run.model) return 'Not recorded';
  const billing = run.billing === 'byok' ? 'your own key'
    : run.billing === 'hosted' ? 'hosted credits'
      : run.billing === 'mock' ? 'mock provider' : '';
  return (
    <>
      <span className="mono" style={{ fontSize: 12 }}>{run.model}</span>
      {run.effort && run.effort !== 'off' ? `, effort ${run.effort}` : ''}
      {billing ? `, ${billing}` : ''}
    </>
  );
}

function guardrailsText(run: Run): string {
  const parts = [
    `Read only ${run.readOnly ? 'on' : 'off'}`,
    run.maxSteps > 0 ? `max ${run.maxSteps} steps` : 'no step limit',
  ];
  const g = run.guardrails;
  if (g) {
    parts.push(`new tabs ${g.allowNewTabs ? 'on' : 'off'}`);
    parts.push(`other sites ${g.allowOffOrigin ? 'allowed' : 'blocked'}`);
    if (g.maxCredits != null) parts.push(`max ${g.maxCredits} credits`);
  }
  return parts.join(', ');
}
