// Tasks tab — the library, the launcher, and live status of every run
// (UI spec §7). Saved, repeatable tasks are called automations in the UI; the
// code keeps the name Task. Compose is where an automation is described (§8).
//
// Routes live in the hash so the back button works and other pages can link
// straight in (Settings › Runs, the side panel's "View full log"):
//   #                                   the list
//   #automation/<id>[/run/<runId>]      one automation and its runs
//   #automation/<id>/data               the table it collected
//   #data/<datasetId>                   a General conversation's table
//   #compose  #compose/<id>             new / edit
//   #compose-from/<runId>/<stepId>      new, filled from a conversation
import { useEffect, useMemo, useState } from 'react';
import {
  db, useLiveQuery, useMeter, useRuns, useTasks, useBilling,
  relTime, scheduleLabel, creditHeadline, creditSubline, compactWhen,
} from '../../src/ui/shared';
import { openPanel, startAutomation, watchRun } from '../../src/ui/panel';
import { instructionFor } from '../../src/ui/segments';
import { DataTable, useDataset } from '../../src/ui/DataTable';
import { COLLECT_INFO_AUTOMATION, InfoButton } from '../../src/ui/InfoButton';
import { send } from '../../src/shared/messages';
import { getSetting } from '../../src/memory/db';
import { costLabel, isLive, stepsLabel } from '../../src/shared/run-stats';
import { automationDatasetId } from '../../src/collect/store';
import { dayChoice, daysFor, type DayChoice } from '../../src/shared/schedule';
import { DEFAULT_COLLECT_LIMITS } from '../../src/collect/dedupe';
import { firstRestricted, restrictedReminder } from '../../src/collect/restricted';
import { DEFAULT_GUARDRAILS, type GuardrailDefaults, type Run, type Task, type TaskCollect } from '../../src/shared/types';
import { AutomationDetail } from './AutomationDetail';
import { GeneralSection } from './General';

type Route =
  | { name: 'list' }
  | { name: 'automation'; id: string; runId?: string; tab?: 'data' }
  | { name: 'data'; datasetId: string }
  | { name: 'compose'; taskId?: string }
  | { name: 'compose-from'; runId: string; stepId: number };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [head, a, b, c] = parts;
  if (head === 'automation' && a) {
    if (b === 'data') return { name: 'automation', id: a, tab: 'data' };
    return { name: 'automation', id: a, runId: b === 'run' ? c : undefined };
  }
  if (head === 'data' && a) return { name: 'data', datasetId: a };
  if (head === 'compose') return { name: 'compose', taskId: a };
  if (head === 'compose-from' && a && b) return { name: 'compose-from', runId: a, stepId: Number(b) };
  return { name: 'list' };
}

function useRoute(): Route {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return useMemo(() => parseRoute(hash), [hash]);
}

export function App() {
  const route = useRoute();
  // A new screen starts at the top; picking another run on the same
  // automation page keeps the scroll position.
  const screenKey = route.name === 'automation' ? `automation/${route.id}` : route.name;
  useEffect(() => { window.scrollTo(0, 0); }, [screenKey]);

  return (
    <Page>
      {route.name === 'automation' && <AutomationDetail taskId={route.id} selectedRunId={route.runId} tab={route.tab ?? 'runs'} />}
      {route.name === 'data' && <ConversationData datasetId={route.datasetId} />}
      {route.name === 'compose' && <ComposeRoute taskId={route.taskId} />}
      {route.name === 'compose-from' && <ComposeFromConversation runId={route.runId} stepId={route.stepId} />}
      {route.name === 'list' && <Home />}
    </Page>
  );
}

function Home() {
  // Drafts are automations whose columns are still being set up in Compose.
  const all = useTasks();
  const tasks = useMemo(() => all?.filter((t) => !t.draft), [all]);
  const runs = useRuns();
  const meter = useMeter();
  const { mode, remaining, allowance } = useBilling();
  const [notice, setNotice] = useState<string | null>(null);

  const liveRuns = useMemo(() => (runs ?? []).filter(isLive), [runs]);
  const runsByTask = useMemo(() => {
    const map = new Map<string, Run[]>();
    for (const r of runs ?? []) {
      if (r.kind === 'general') continue;
      map.set(r.taskId, [...(map.get(r.taskId) ?? []), r]);
    }
    return map;
  }, [runs]);

  const waiting = liveRuns.filter((r) => r.state === 'paused:gate').length;

  const play = async (task: Task, setup?: boolean) => {
    setNotice(null);
    const refusal = await startAutomation(task, runs ?? [], { setup });
    if (refusal) setNotice(refusal);
  };

  // Billing-aware, like the panel footer and Spending: a BYOK user has no
  // credit allowance, so quoting one is simply untrue.
  const headerStatus = waiting > 0
    ? `${waiting} waiting on you`
    : liveRuns.length > 0
      ? `${liveRuns.length} running`
      : mode === 'byok'
        ? `${Math.round((meter?.byokTokens ?? 0) / 1000)}K tokens · $${(meter?.byokCostUsd ?? 0).toFixed(2)} this month`
        : mode === 'mock'
          ? 'mock provider'
          : creditHeadline(remaining, allowance);

  return (
    <>
      <GeneralSection runs={runs ?? []} status={headerStatus} />
      <h2 className="h3" style={{ marginBottom: 14 }}>Automations</h2>
      {notice && <div className="alert" style={{ marginBottom: 14 }}>{notice}</div>}
      {(tasks ?? []).length === 0 && (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 20px' }}>
          Start with something you&rsquo;d otherwise do by hand twice a week. Reading and summarising is a safer first try than submitting.
        </p>
      )}
      <div className="grid-2">
        {(tasks ?? []).map((t) => (
          <AutomationCard
            key={t.id}
            task={t}
            runs={runsByTask.get(t.id) ?? []}
            onPlay={(setup) => void play(t, setup)}
            onDelete={() => void send({ type: 'task:delete', taskId: t.id })}
          />
        ))}
        <a className="add-card" href="#compose" style={{ textDecoration: 'none' }}>
          <span aria-hidden style={{ fontSize: 21 }}>+</span>
          <span>New automation</span>
        </a>
      </div>
      {/* The rolling-average estimate is denominated in credits, so it only
          means anything on the hosted tier. */}
      {mode === 'hosted' && (
        <div style={{ marginTop: 24 }}>
          <span className="mono meta">{creditSubline(remaining, allowance, meter)}</span>
        </div>
      )}
    </>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ maxWidth: 880, margin: '0 auto', padding: '32px 20px' }}>
      <div className="page" style={{ borderRadius: 12 }}>{children}</div>
    </div>
  );
}

// Card border carries run state (UI §7.1): hairline idle, ink-60 running,
// 2px ink when it wants you. Trash is hidden while running, never disabled.
// The whole card opens the automation's runs; the title is the keyboard link.
function AutomationCard({
  task, runs, onPlay, onDelete,
}: {
  task: Task;
  runs: Run[];
  onPlay: (setup?: boolean) => void;
  onDelete: () => void;
}) {
  // A setup run waiting on the column picker holds no slot, so isLive skips it.
  const run = runs.find(isLive) ?? runs.find((r) => r.state === 'paused:input');
  const needsYou = run?.state === 'paused:gate' || run?.state === 'paused:input';
  const running = run != null && !needsYou;
  // A repair that failed (approved canvas: "Needs attention"): the card says
  // why and offers the one thing that fixes it.
  const attention = !run ? task.collect?.attention : undefined;
  const cls = needsYou || attention ? 'card card--attention' : running ? 'card card--running' : 'card';
  const href = `#automation/${task.id}`;
  const lastCompleted = runs
    .filter((r) => r.state === 'complete' && r.endedAt != null)
    .reduce<number | undefined>((t, r) => (t == null || r.endedAt! > t ? r.endedAt : t), undefined);
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  const hasTable = task.collect != null;

  return (
    <div className={cls} onClick={() => { location.hash = href; }} style={{ cursor: 'pointer' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
        <a className="card__title" href={href} onClick={stop} style={{ flex: 1, color: 'inherit', textDecoration: 'none' }}>{task.title}</a>
        {attention
          ? <span className="pill">Needs attention</span>
          : task.missedReason && <span className="pill">Didn&rsquo;t run</span>}
      </div>
      {needsYou && (
        <div style={{ marginTop: 10 }}>
          <span className="pill" style={{ padding: '6px 9px' }}>
            {run?.state === 'paused:input' ? 'Waiting for you to choose the columns' : 'Action awaiting your approval'}
          </span>
        </div>
      )}
      {attention && (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '10px 0 0' }}>
          {attention.reason} Run it once to re-learn the page.
        </p>
      )}
      <div className="card__foot">
        <span className="card__meta" style={{ lineHeight: 1.8 }}>
          {running
            ? `step ${stepsLabel(run)} · ${costLabel(run)}`
            : (
              <>
                {runs.length > 0 && (
                  <><a href={href} onClick={stop} style={{ color: 'var(--ink)' }}>{runs.length === 1 ? '1 run' : `${runs.length} runs`}</a>{' · '}</>
                )}
                {task.missedReason
                  ? `${scheduleLabel(task)} · ${task.missedReason}`
                  : `${lastCompleted != null ? `last completed ${compactWhen(lastCompleted)}` : relTime(task.lastRunAt)} · ${scheduleLabel(task)}`}
              </>
            )}
          {hasTable && <CardRows taskId={task.id} datasetId={task.collect!.datasetId} onClick={stop} />}
        </span>
        <span className="card__controls" onClick={stop}>
          {/* Controls are hidden while running, never disabled (UI §7.2) —
              a disabled control invites a click that does nothing. */}
          {attention ? (
            <button className="btn btn--solid" style={{ height: 30, padding: '0 12px' }} onClick={() => onPlay(true)}>Run and re-learn</button>
          ) : !running && !needsYou && (
            <>
              <button aria-label="Delete automation" className="icon-trash" style={iconBtn} onClick={() => {
                const what = hasTable ? 'Its schedule, its run history, its remembered path and the data it collected go with it.' : 'Its schedule, its run history and its remembered path go with it.';
                if (confirm(`Delete "${task.title}"? ${what}`)) onDelete();
              }}>🗑</button>
              <a aria-label="Edit automation" href={`#compose/${task.id}`} style={{ ...iconBtn, textDecoration: 'none' }}>✎</a>
              <button aria-label="Run automation" style={iconBtn} onClick={() => onPlay()}>▶</button>
            </>
          )}
          {run && (
            <button aria-label="Watch run" style={iconBtn} onClick={() => void watchRun(run.id)}>◉</button>
          )}
        </span>
      </div>
    </div>
  );
}

// "24 rows  2 new today" under a card that collects data.
function CardRows({ taskId, datasetId, onClick }: { taskId: string; datasetId: string; onClick: (e: React.MouseEvent) => void }) {
  const counts = useLiveQuery(async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const [table, today] = await Promise.all([
      db.datasets.get(datasetId),
      db.rows.where('[datasetId+collectedAt]').between([datasetId, start.getTime()], [datasetId, Infinity]).count(),
    ]);
    return { rows: table?.rowCount ?? 0, today };
  }, [datasetId]);
  if (!counts) return null;
  return (
    <span style={{ display: 'block' }}>
      <a href={`#automation/${taskId}/data`} onClick={onClick} style={{ color: 'var(--ink)' }}>
        {counts.rows === 1 ? '1 row' : `${counts.rows} rows`}
      </a>
      {counts.today > 0 ? ` · ${counts.today} new today` : ''}
    </span>
  );
}

const iconBtn: React.CSSProperties = {
  background: 'none', border: 'none', cursor: 'pointer', fontSize: 16,
  color: 'var(--ink-60)', padding: 2,
};

// --------------------------------------------------------------- compose ---

function ComposeRoute({ taskId }: { taskId?: string }) {
  const task = useLiveQuery(() => (taskId ? db.tasks.get(taskId).then((t) => t ?? null) : null), [taskId]);
  if (taskId && task === undefined) return null; // loading
  if (taskId && task === null) {
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>This automation no longer exists. <a href="#">Back to automations</a></p>;
  }
  return <Compose key={taskId ?? 'new'} existing={task ?? undefined} />;
}

// "Save as automation" from a general conversation: the instruction becomes
// the description, and the sites the conversation actually used become the
// automation's sites — the first one is where it starts. When that
// instruction collected a table, the automation takes it over, columns and
// rows, so it can be saved straight away.
function ComposeFromConversation({ runId, stepId }: { runId: string; stepId: number }) {
  const prefill = useLiveQuery(async () => {
    const [run, steps] = await Promise.all([
      db.runs.get(runId),
      db.steps.where('runId').equals(runId).sortBy('id'),
    ]);
    if (!run) return null;
    const instruction = instructionFor(steps, stepId)?.note ?? run.taskTitle;
    const sites = run.sitesVisited ?? [];
    const datasetId = steps.find((s) => s.id === stepId)?.datasetId;
    return { title: instruction, site: sites[0] ?? '', extraSites: sites.slice(1), ...(datasetId ? { datasetId } : {}) };
  }, [runId, stepId]);
  if (prefill === undefined) return null;
  if (prefill === null) {
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>That conversation no longer exists. <a href="#compose">Start a new automation</a></p>;
  }
  return <Compose key={`${runId}/${stepId}`} prefill={prefill} />;
}

// A General conversation's table (#data/<datasetId>), from its Done row.
function ConversationData({ datasetId }: { datasetId: string }) {
  const table = useDataset(datasetId);
  const done = useLiveQuery(async () => {
    if (!table) return null;
    const step = await db.steps.where('runId').equals(table.runId).filter((s) => s.datasetId === datasetId && s.verb === 'Done').first();
    return step?.id ?? null;
  }, [table?.runId, datasetId]);
  if (table === undefined) return null;
  if (table === null) {
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>That table no longer exists. <a href="#">Back to General and automations</a></p>;
  }
  if (table.taskId) {
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>This table now belongs to an automation. <a href={`#automation/${table.taskId}/data`}>Open it there</a></p>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <a href="#" style={{ color: 'var(--ink-60)', textDecoration: 'none', alignSelf: 'flex-start' }}>&larr; General and automations</a>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
          <h1 className="h3" style={{ flex: '1 1 420px', lineHeight: 1.4 }}>{table.title}</h1>
          {done != null && (
            <a className="btn btn--outline" href={`#compose-from/${table.runId}/${done}`} style={{ textDecoration: 'none', flex: 'none' }}>Save as automation</a>
          )}
        </div>
        <span className="meta" style={{ color: 'var(--ink-60)' }}>Collected in a General conversation</span>
      </div>
      <DataTable dataset={table} title={table.title} />
    </div>
  );
}

// Compose (UI §8): textarea + setting rows, Save returns to where you came from.
// Read-only defaults ON (§8.2); write-implying words surface a hint but
// never flip the default silently.
const WRITE_HINT = /\b(submit|send|pay|rename|upload|post|delete)\b/i;

// Parses one origin per line (or comma separated), tolerating a missing scheme.
function parseOrigins(raw: string): { origins: string[]; bad: string[] } {
  const origins: string[] = [];
  const bad: string[] = [];
  for (const piece of raw.split(/[\n,]/).map((s) => s.trim()).filter(Boolean)) {
    try {
      origins.push(new URL(piece.startsWith('http') ? piece : `https://${piece}`).origin);
    } catch {
      bad.push(piece);
    }
  }
  return { origins: [...new Set(origins)], bad };
}

// The schedule picker: presets first, then single days (Monday first).
const DAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

interface Prefill {
  title: string;
  site: string;
  extraSites: string[];
  datasetId?: string; // the table a conversation collected
}

function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <span className="mono meta">{on ? 'on' : 'off'}</span>
      <button
        className={`toggle${on ? ' toggle--on' : ''}`}
        aria-pressed={on}
        aria-label={`${label}, ${on ? 'on' : 'off'}`}
        onClick={() => onChange(!on)}
        style={{ border: 'none' }}
      ><span className="toggle__knob" /></button>
    </span>
  );
}

const linkButton: React.CSSProperties = {
  background: 'none', border: 0, padding: 0, color: 'var(--ink)', font: 'inherit', textDecoration: 'underline', cursor: 'pointer',
};

function Compose({ existing, prefill }: { existing?: Task; prefill?: Prefill }) {
  // A new automation gets its id now: "OK, find the columns" saves it as a
  // draft under this id, and Save turns that draft into the automation.
  const [id] = useState(() => existing?.id ?? crypto.randomUUID());
  const [defaults, setDefaults] = useState<GuardrailDefaults>(DEFAULT_GUARDRAILS);
  const [title, setTitle] = useState(existing?.title ?? prefill?.title ?? '');
  const [site, setSite] = useState(existing?.site ?? prefill?.site ?? '');
  const [extra, setExtra] = useState((existing?.extraSites ?? prefill?.extraSites ?? []).join('\n'));
  const [readOnly, setReadOnly] = useState(existing?.readOnly ?? DEFAULT_GUARDRAILS.readOnly);
  const [maxSteps, setMaxSteps] = useState(existing?.maxSteps ?? DEFAULT_GUARDRAILS.maxSteps);
  const [scheduled, setScheduled] = useState(existing?.schedule != null);
  const [day, setDay] = useState<DayChoice>(dayChoice(existing?.schedule?.days));
  const [time, setTime] = useState(existing?.schedule?.time ?? '09:00');
  const [collectOn, setCollectOn] = useState(existing?.collect?.enabled ?? prefill?.datasetId != null);
  const [info, setInfo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The stored copy: a draft while the columns are set up, or the automation
  // being edited. The setup run writes the confirmed columns onto it.
  const stored = useLiveQuery(() => db.tasks.get(id).then((t) => t ?? null), [id]);
  const setupRun = useLiveQuery(
    () => db.runs.where('taskId').equals(id).toArray()
      .then((rs) => rs.filter((r) => r.setup).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null),
    [id],
  );
  const fromConversation = useDataset(prefill?.datasetId);
  const datasetId = stored?.collect?.datasetId ?? prefill?.datasetId ?? automationDatasetId(id);
  const table = useDataset(datasetId);
  const recipe = stored?.collect?.confirmedAt != null ? stored.collect.recipe
    : fromConversation?.taskId === '' ? fromConversation.recipe : undefined;
  const confirmed = recipe != null;

  // New automations inherit the saved Guardrails profile (Settings →
  // Guardrails), not the compile-time constants. Editing keeps its own.
  useEffect(() => {
    void getSetting('guardrails', DEFAULT_GUARDRAILS).then((g) => {
      setDefaults(g);
      if (!existing) {
        setReadOnly(g.readOnly);
        setMaxSteps(g.maxSteps);
      }
    });
  }, [existing]);

  const writeHint = WRITE_HINT.test(title);
  // A draft (columns being set up) is still a new automation.
  const isNew = !existing || existing.draft === true;
  const leave = () => { location.hash = isNew ? '' : `#automation/${existing!.id}`; };
  const restricted = firstRestricted([site, ...extra.split(/[\n,]/)].map((s) => s.trim()).filter(Boolean)
    .map((s) => (s.startsWith('http') ? s : `https://${s}`)));
  const settingUp = setupRun != null && (isLive(setupRun) || setupRun.state === 'paused:input');

  // The automation as the form describes it, or null with the reason shown.
  const build = (): Task | null => {
    if (!title.trim()) {
      setError('Describe the automation first.');
      return null;
    }
    let origin: string;
    try {
      origin = new URL(site.startsWith('http') ? site : `https://${site}`).origin;
    } catch {
      setError('The site needs to be a URL, like https://expenses.example.com');
      return null;
    }
    const { origins: extraOrigins, bad } = parseOrigins(extra);
    if (bad.length > 0) {
      setError(`These don't look like site URLs: ${bad.join(', ')}`);
      return null;
    }
    return {
      id,
      title: title.trim(),
      site: origin,
      extraSites: extraOrigins.filter((o) => o !== origin),
      readOnly,
      maxSteps,
      allowNewTabs: existing?.allowNewTabs ?? defaults.allowNewTabs,
      allowOffOrigin: existing?.allowOffOrigin ?? defaults.allowOffOrigin,
      allowIframes: existing?.allowIframes ?? defaults.allowIframes,
      schedule: scheduled ? { days: daysFor(day, existing?.schedule?.days ?? []), time } : null,
      createdAt: existing?.createdAt ?? stored?.createdAt ?? Date.now(),
      lastRunAt: existing?.lastRunAt,
      missedReason: existing?.missedReason,
    };
  };

  // "OK, find the columns" and "Change columns": save the draft, then run it
  // once in setup mode with the panel open beside the page.
  const findColumns = async () => {
    setError(null);
    const task = build();
    if (!task) return;
    setBusy(true);
    await openPanel(); // first: it needs this click's user gesture
    try {
      await send({ type: 'task:draft', task });
      const out = await send<{ runId: string }>({ type: 'run:start', taskId: id, setup: true });
      await send({ type: 'panel:watch', runId: out.runId });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setError(null);
    const task = build();
    if (!task) return;
    if (collectOn && !confirmed) return setError('Confirm the columns first.');
    const collect: TaskCollect | undefined = collectOn
      ? { enabled: true, datasetId, maxNewPerRun: stored?.collect?.maxNewPerRun ?? DEFAULT_COLLECT_LIMITS.maxNew }
      : undefined;
    setBusy(true);
    try {
      await send({ type: 'task:save', task: collect ? { ...task, collect } : task });
      leave();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  // Cancel on a new automation throws away its draft, setup run and rows.
  const cancel = async () => {
    if (stored?.draft || (existing && settingUp)) {
      await send({ type: 'task:cancelDraft', taskId: id }).catch(() => {});
    }
    leave();
  };

  const keyName = recipe?.fields.find((f) => f.id === recipe.keyField)?.name;
  const visible = recipe?.fields.filter((f) => !f.hidden) ?? [];
  const rows = table?.rowCount ?? fromConversation?.rowCount ?? 0;
  const cap = stored?.collect?.maxNewPerRun ?? DEFAULT_COLLECT_LIMITS.maxNew;

  return (
    <>
      <h2 className="h3" style={{ marginBottom: 18 }}>{isNew ? 'New automation' : 'Edit automation'}</h2>
      {prefill && (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 14px' }}>
          Filled in from your conversation. Check the sites: it starts on the first one it used.
        </p>
      )}
      <textarea
        className="textarea"
        style={{ marginBottom: 16 }}
        aria-label="Automation description"
        placeholder="Describe what the automation should do. It repeats this every time it runs."
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      {writeHint && readOnly && (
        <div className="alert" style={{ marginBottom: 14 }}>
          This description sounds like it changes something — it probably needs read only turned off. Your call; the default stays on.
        </div>
      )}
      <div className="setting-row">
        <span>Start on</span>
        <input className="input mono" style={{ width: 260, fontSize: 12 }} placeholder="https://" value={site} onChange={(e) => setSite(e.target.value)} aria-label="Start site URL" />
      </div>
      <div className="setting-row" style={{ alignItems: 'flex-start' }}>
        <span style={{ paddingTop: 8 }}>
          Also allowed
          <span className="meta" style={{ display: 'block', color: 'var(--ink-60)', maxWidth: '30ch' }}>
            Other sites this automation may use. One per line.
          </span>
        </span>
        <textarea
          className="input mono"
          style={{ width: 260, fontSize: 12, height: 62, resize: 'vertical', padding: '8px 10px' }}
          placeholder="https://another.example.com"
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          aria-label="Additional allowed sites"
        />
      </div>
      <div className="setting-row">
        <span>Read only</span>
        <Toggle on={readOnly} label="Read only" onChange={setReadOnly} />
      </div>

      {/* Collect data (approved canvas: "New automation with Collect data
          switched on" and "…with its columns confirmed"). */}
      <div style={{ padding: '12px 0', borderTop: '1px solid var(--rule)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            Collect data
            <InfoButton open={info} label="What Collect data does" onClick={() => setInfo(!info)} />
          </span>
          <Toggle
            on={collectOn}
            label="Collect data"
            onChange={(on) => {
              setCollectOn(on);
              if (on && !confirmed) setInfo(true);
            }}
          />
        </div>
        {info && <p id="collect-info" className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>{COLLECT_INFO_AUTOMATION}</p>}

        {collectOn && confirmed && !settingUp && (
          <div style={{ background: 'var(--wash)', borderRadius: 'var(--r-ctrl)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 500 }}>{visible.length} {visible.length === 1 ? 'column' : 'columns'} confirmed</span>
              <button style={linkButton} disabled={busy} onClick={() => void findColumns()}>Change columns</button>
            </div>
            <div className="mono" style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{visible.map((f) => f.name).join('  ')}</div>
            <div style={{ color: 'var(--ink-60)' }}>
              {rows > 0 && (stored?.draft || prefill?.datasetId
                ? `${rows === 1 ? '1 item' : `${rows} items`} found so far ${rows === 1 ? 'is' : 'are'} kept as the first rows. `
                : `${rows === 1 ? '1 row' : `${rows} rows`} collected so far. `)}
              Repeats are spotted by {keyName ?? 'all the values together'}; each run saves at most {cap} new items.
            </div>
          </div>
        )}

        {collectOn && settingUp && (
          <div role="status" style={{ borderLeft: '2px solid var(--ink)', background: 'var(--wash)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 500 }}>Setting up the columns in the side panel</div>
            <p className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>
              {setupRun?.state === 'paused:input'
                ? 'Choose the columns in the side panel. Save is enabled as soon as you confirm them.'
                : 'The agent is finding the repeating items on the start page.'}
            </p>
            <div><button className="btn btn--outline" style={{ height: 30, padding: '0 12px' }} onClick={() => void watchRun(setupRun!.id)}>Show the side panel</button></div>
          </div>
        )}

        {collectOn && !confirmed && !settingUp && (
          <div role="status" style={{ borderLeft: '2px solid var(--ink)', background: 'var(--wash)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 500 }}>Confirm the columns before saving</div>
            <p className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>
              When you click OK, the agent opens the start page, finds the repeating items and shows what it can save from each one. You choose the columns in the side panel. Nothing is saved until you confirm them.
            </p>
            {setupRun && setupRun.state !== 'complete' && (
              <p className="prose" style={{ margin: 0, maxWidth: '62ch', lineHeight: 1.65 }}>
                The last try stopped{setupRun.error && !setupRun.error.startsWith('no-access:') ? `: ${setupRun.error}` : '.'} Try again, or open the page with the list as the start page.
              </p>
            )}
            {restricted && (
              <p className="prose" style={{ margin: 0, maxWidth: '62ch', lineHeight: 1.65, paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
                {restrictedReminder(restricted)}
              </p>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
              <button className="btn btn--solid" style={{ height: 32, padding: '0 14px' }} disabled={busy} onClick={() => void findColumns()}>OK, find the columns</button>
              <button className="btn btn--ghost" style={{ height: 32, padding: '0 12px' }} onClick={() => setCollectOn(false)}>Turn Collect data off</button>
            </div>
          </div>
        )}

        {!collectOn && existing?.collect?.recipe && (
          <p className="meta" style={{ margin: 0, color: 'var(--ink-60)' }}>
            Off: runs stop collecting. The rows already collected are kept until you delete them.
          </p>
        )}
      </div>

      <div className="setting-row">
        <span>Max steps</span>
        <span className="stepper">
          <input
            className="mono" aria-label="Max steps" type="number" min={1} max={200}
            value={maxSteps} onChange={(e) => setMaxSteps(Number(e.target.value))}
          />
        </span>
      </div>
      <div className="setting-row" style={{ borderBottom: scheduled ? undefined : '1px solid var(--rule)', marginBottom: scheduled ? 0 : 20 }}>
        <span>Run automatically</span>
        <Toggle on={scheduled} label="Run automatically" onChange={setScheduled} />
      </div>
      {scheduled && (
        <div style={{ marginBottom: 20, paddingBottom: 12, borderBottom: '1px solid var(--rule)' }}>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
            <select className="input" value={day} onChange={(e) => setDay(e.target.value as DayChoice)} aria-label="Days">
              <option value="every">Every day</option>
              <option value="weekdays">Weekdays</option>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={String(d)}>{DAY_NAMES[d]}</option>)}
              {day === 'custom' && (
                <option value="custom">{(existing?.schedule?.days ?? []).map((d) => DAY_NAMES[d]).join(', ')}</option>
              )}
            </select>
            <input className="input mono" style={{ width: 120 }} type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />
          </div>
          <div style={{ background: 'var(--wash)', borderRadius: 'var(--r-ctrl)', padding: '12px 13px' }}>
            <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 10px' }}>
              Scheduled automations only run while Chrome is open. If Chrome is closed at the time, the run is marked as missed and waits for you.
            </p>
            <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
              Because nobody is watching, scheduled runs stay read only. Anything needing approval pauses and notifies you instead.
            </p>
          </div>
        </div>
      )}
      {error && <div className="alert" style={{ marginBottom: 14 }}>{error}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn btn--solid" style={{ padding: '0 18px' }} disabled={busy || (collectOn && !confirmed)} onClick={() => void save()}>Save</button>
        <button className="btn btn--ghost" onClick={() => void cancel()}>Cancel</button>
        {collectOn && !confirmed && <span style={{ color: 'var(--ink-60)' }}>Confirm the columns to save this automation.</span>}
      </div>
    </>
  );
}
