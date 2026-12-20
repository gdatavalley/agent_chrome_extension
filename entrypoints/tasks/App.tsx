// Tasks tab — the library, the launcher, and live status of every run
// (UI spec §7). Saved, repeatable tasks are called automations in the UI; the
// code keeps the name Task. Compose is where an automation is described (§8).
//
// Routes live in the hash so the back button works and other pages can link
// straight in (Settings › Runs, the side panel's "View full log"):
//   #                                   the list
//   #automation/<id>[/run/<runId>]      one automation and its runs
//   #compose  #compose/<id>             new / edit
//   #compose-from/<runId>/<stepId>      new, filled from a conversation
import { useEffect, useMemo, useState } from 'react';
import {
  db, useLiveQuery, useMeter, useRuns, useTasks, useBilling,
  relTime, scheduleLabel, creditHeadline, creditSubline, compactWhen,
} from '../../src/ui/shared';
import { startAutomation, watchRun } from '../../src/ui/panel';
import { instructionFor } from '../../src/ui/segments';
import { send } from '../../src/shared/messages';
import { getSetting } from '../../src/memory/db';
import { costLabel, isLive, stepsLabel } from '../../src/shared/run-stats';
import { DEFAULT_GUARDRAILS, type GuardrailDefaults, type Run, type Task } from '../../src/shared/types';
import { AutomationDetail } from './AutomationDetail';
import { GeneralSection } from './General';

type Route =
  | { name: 'list' }
  | { name: 'automation'; id: string; runId?: string }
  | { name: 'compose'; taskId?: string }
  | { name: 'compose-from'; runId: string; stepId: number };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [head, a, b, c] = parts;
  if (head === 'automation' && a) return { name: 'automation', id: a, runId: b === 'run' ? c : undefined };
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
      {route.name === 'automation' && <AutomationDetail taskId={route.id} selectedRunId={route.runId} />}
      {route.name === 'compose' && <ComposeRoute taskId={route.taskId} />}
      {route.name === 'compose-from' && <ComposeFromConversation runId={route.runId} stepId={route.stepId} />}
      {route.name === 'list' && <Home />}
    </Page>
  );
}

function Home() {
  const tasks = useTasks();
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

  const play = async (task: Task) => {
    setNotice(null);
    const refusal = await startAutomation(task, runs ?? []);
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
            onPlay={() => void play(t)}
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
  onPlay: () => void;
  onDelete: () => void;
}) {
  const run = runs.find(isLive);
  const needsYou = run?.state === 'paused:gate';
  const running = run != null && !needsYou;
  const cls = needsYou ? 'card card--attention' : running ? 'card card--running' : 'card';
  const href = `#automation/${task.id}`;
  const lastCompleted = runs
    .filter((r) => r.state === 'complete' && r.endedAt != null)
    .reduce<number | undefined>((t, r) => (t == null || r.endedAt! > t ? r.endedAt : t), undefined);
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className={cls} onClick={() => { location.hash = href; }} style={{ cursor: 'pointer' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
        <a className="card__title" href={href} onClick={stop} style={{ flex: 1, color: 'inherit', textDecoration: 'none' }}>{task.title}</a>
        {task.missedReason && <span className="pill">Didn&rsquo;t run</span>}
      </div>
      {needsYou && <div style={{ marginTop: 10 }}><span className="pill" style={{ padding: '6px 9px' }}>Action awaiting your approval</span></div>}
      <div className="card__foot">
        <span className="card__meta">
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
        </span>
        <span className="card__controls" onClick={stop}>
          {/* Controls are hidden while running, never disabled (UI §7.2) —
              a disabled control invites a click that does nothing. */}
          {!running && !needsYou && (
            <>
              <button aria-label="Delete automation" className="icon-trash" style={iconBtn} onClick={() => {
                if (confirm(`Delete "${task.title}"? Its schedule, its run history and its remembered path go with it.`)) onDelete();
              }}>🗑</button>
              <a aria-label="Edit automation" href={`#compose/${task.id}`} style={{ ...iconBtn, textDecoration: 'none' }}>✎</a>
              <button aria-label="Run automation" style={iconBtn} onClick={onPlay}>▶</button>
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
// automation's sites — the first one is where it starts.
function ComposeFromConversation({ runId, stepId }: { runId: string; stepId: number }) {
  const prefill = useLiveQuery(async () => {
    const [run, steps] = await Promise.all([
      db.runs.get(runId),
      db.steps.where('runId').equals(runId).sortBy('id'),
    ]);
    if (!run) return null;
    const instruction = instructionFor(steps, stepId)?.note ?? run.taskTitle;
    const sites = run.sitesVisited ?? [];
    return { title: instruction, site: sites[0] ?? '', extraSites: sites.slice(1) };
  }, [runId, stepId]);
  if (prefill === undefined) return null;
  if (prefill === null) {
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>That conversation no longer exists. <a href="#compose">Start a new automation</a></p>;
  }
  return <Compose key={`${runId}/${stepId}`} prefill={prefill} />;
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

function Compose({
  existing, prefill,
}: {
  existing?: Task;
  prefill?: { title: string; site: string; extraSites: string[] };
}) {
  const [defaults, setDefaults] = useState<GuardrailDefaults>(DEFAULT_GUARDRAILS);
  const [title, setTitle] = useState(existing?.title ?? prefill?.title ?? '');
  const [site, setSite] = useState(existing?.site ?? prefill?.site ?? '');
  const [extra, setExtra] = useState((existing?.extraSites ?? prefill?.extraSites ?? []).join('\n'));
  const [readOnly, setReadOnly] = useState(existing?.readOnly ?? DEFAULT_GUARDRAILS.readOnly);
  const [maxSteps, setMaxSteps] = useState(existing?.maxSteps ?? DEFAULT_GUARDRAILS.maxSteps);
  const [scheduled, setScheduled] = useState(existing?.schedule != null);
  const [day, setDay] = useState(existing?.schedule?.days[0] ?? 1);
  const [time, setTime] = useState(existing?.schedule?.time ?? '09:00');
  const [error, setError] = useState<string | null>(null);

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
  const leave = () => { location.hash = existing ? `#automation/${existing.id}` : ''; };

  const save = async () => {
    if (!title.trim()) return setError('Describe the automation first.');
    let origin: string;
    try {
      const u = new URL(site.startsWith('http') ? site : `https://${site}`);
      origin = u.origin;
    } catch {
      return setError('The site needs to be a URL, like https://expenses.example.com');
    }
    const { origins: extraOrigins, bad } = parseOrigins(extra);
    if (bad.length > 0) {
      return setError(`These don't look like site URLs: ${bad.join(', ')}`);
    }
    const task: Task = {
      id: existing?.id ?? crypto.randomUUID(),
      title: title.trim(),
      site: origin,
      extraSites: extraOrigins.filter((o) => o !== origin),
      readOnly,
      maxSteps,
      allowNewTabs: existing?.allowNewTabs ?? defaults.allowNewTabs,
      allowOffOrigin: existing?.allowOffOrigin ?? defaults.allowOffOrigin,
      allowIframes: existing?.allowIframes ?? defaults.allowIframes,
      schedule: scheduled ? { days: [day], time } : null,
      createdAt: existing?.createdAt ?? Date.now(),
      lastRunAt: existing?.lastRunAt,
      missedReason: existing?.missedReason,
    };
    await send({ type: 'task:save', task });
    leave();
  };

  return (
    <>
      <h2 className="h3" style={{ marginBottom: 18 }}>{existing ? 'Edit automation' : 'New automation'}</h2>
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
        <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <span className="mono meta">{readOnly ? 'on' : 'off'}</span>
          <button
            className={`toggle${readOnly ? ' toggle--on' : ''}`}
            aria-label={`Read only — ${readOnly ? 'on' : 'off'}`}
            onClick={() => setReadOnly(!readOnly)}
            style={{ border: 'none' }}
          ><span className="toggle__knob" /></button>
        </span>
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
      <div className="setting-row" style={{ borderBottom: '1px solid var(--rule)', marginBottom: 20 }}>
        <span>Run automatically</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <span className="mono meta">{scheduled ? 'on' : 'off'}</span>
          <button
            className={`toggle${scheduled ? ' toggle--on' : ''}`}
            aria-label={`Run automatically — ${scheduled ? 'on' : 'off'}`}
            onClick={() => setScheduled(!scheduled)}
            style={{ border: 'none' }}
          ><span className="toggle__knob" /></button>
        </span>
      </div>
      {scheduled && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
            <select className="input" value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Day of week">
              {['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays']
                .map((d, i) => <option key={d} value={i}>{d}</option>)}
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
      <button className="btn btn--solid" style={{ padding: '0 18px' }} onClick={() => void save()}>Save</button>
      <button className="btn btn--ghost" style={{ marginLeft: 8 }} onClick={leave}>Cancel</button>
    </>
  );
}
