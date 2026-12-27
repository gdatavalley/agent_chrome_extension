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
  db, useLiveQuery, useMeter, useRuns, useTasks, useBilling, useFreshBalance,
  relTime, scheduleLabel, creditHeadline, creditSubline, compactWhen,
} from '../../src/ui/shared';
import { openPanel, startAutomation, watchRun } from '../../src/ui/panel';
import { instructionFor } from '../../src/ui/segments';
import { DataTable, useDataset } from '../../src/ui/DataTable';
import { collectInfoAutomation, InfoButton } from '../../src/ui/InfoButton';
import { send } from '../../src/shared/messages';
import { getSetting } from '../../src/memory/db';
import { costLabel, formatUsdFixed, isLive, needsAccount, outcomeLabel, stepsLabel } from '../../src/shared/run-stats';
import { automationDatasetId } from '../../src/collect/store';
import { dayChoice, daysFor, type DayChoice } from '../../src/shared/schedule';
import { DEFAULT_COLLECT_LIMITS } from '../../src/collect/dedupe';
import { firstRestricted } from '../../src/collect/restricted';
import { firstKeySite, permissionPattern, taskOrigins } from '../../src/shared/origins';
import { formatNumber, locale, t, tm, tn, type Key } from '../../src/i18n/core';
import { rich } from '../../src/i18n/rich';
import { errorText } from '../../src/i18n/log';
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
  useFreshBalance();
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
  const billing = useBilling();
  const { mode } = billing;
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

  const waiting = liveRuns.filter((r) => r.state === 'paused:gate' || needsAccount(r)).length;

  const play = async (task: Task, setup?: boolean) => {
    setNotice(null);
    const refusal = await startAutomation(task, runs ?? [], { setup });
    if (refusal) setNotice(refusal);
  };

  // Billing-aware, like the panel footer and Spending: a BYOK user has no
  // credit allowance, so quoting one is simply untrue.
  const headerStatus = waiting > 0
    ? tn('tasks.status.waiting', waiting)
    : liveRuns.length > 0
      ? tn('tasks.status.running', liveRuns.length)
      : mode === 'byok'
        ? t('tasks.status.byok', {
          tokens: formatNumber(Math.round((meter?.byokTokens ?? 0) / 1000)),
          usd: formatUsdFixed(meter?.byokCostUsd ?? 0),
        })
        : mode === 'mock'
          ? t('tasks.status.mock')
          : billing.loaded ? creditHeadline(billing) : '';

  return (
    <>
      <GeneralSection runs={runs ?? []} status={headerStatus} />
      <h2 className="h3" style={{ marginBottom: 14 }}>{t('tasks.automations')}</h2>
      {notice && <div className="alert" style={{ marginBottom: 14 }}>{notice}</div>}
      {(tasks ?? []).length === 0 && (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 20px' }}>
          {t('tasks.empty')}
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
          <span>{t('tasks.newAutomation')}</span>
        </a>
      </div>
      {/* The rolling-average estimate is denominated in credits, so it only
          means anything on the hosted tier. */}
      {mode === 'hosted' && (
        <div style={{ marginTop: 24 }}>
          <span className="mono meta">{creditSubline(billing, meter)}</span>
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
  const waitingOnAccount = run != null && needsAccount(run);
  const needsYou = run?.state === 'paused:gate' || run?.state === 'paused:input' || waitingOnAccount;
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
          ? <span className="pill">{t('tasks.card.needsAttention')}</span>
          : task.missedReason && <span className="pill">{t('tasks.card.didntRun')}</span>}
      </div>
      {needsYou && (
        <div style={{ marginTop: 10 }}>
          <span className="pill" style={{ padding: '6px 9px' }}>
            {waitingOnAccount ? outcomeLabel(run) : t(run?.state === 'paused:input' ? 'tasks.card.chooseColumns' : 'tasks.card.awaitingApproval')}
          </span>
        </div>
      )}
      {attention && (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '10px 0 0' }}>
          {t('tasks.card.attention', { reason: tm(attention.reasonMsg, attention.reason) })}
        </p>
      )}
      <div className="card__foot">
        <span className="card__meta" style={{ lineHeight: 1.8 }}>
          {running
            ? t('tasks.card.runningMeta', { steps: stepsLabel(run), cost: costLabel(run) })
            : (
              <>
                {runs.length > 0 && (
                  <><a href={href} onClick={stop} style={{ color: 'var(--ink)' }}>{tn('count.runs', runs.length)}</a>{' · '}</>
                )}
                {task.missedReason
                  ? `${scheduleLabel(task)} · ${tm(task.missedMsg, task.missedReason)}`
                  : `${lastCompleted != null ? t('tasks.card.lastCompleted', { when: compactWhen(lastCompleted) }) : relTime(task.lastRunAt)} · ${scheduleLabel(task)}`}
              </>
            )}
          {hasTable && <CardRows taskId={task.id} datasetId={task.collect!.datasetId} onClick={stop} />}
        </span>
        <span className="card__controls" onClick={stop}>
          {/* Controls are hidden while running, never disabled (UI §7.2) —
              a disabled control invites a click that does nothing. */}
          {attention ? (
            <button className="btn btn--solid" style={{ height: 30, padding: '0 12px' }} onClick={() => onPlay(true)}>{t('tasks.card.runRelearn')}</button>
          ) : !running && !needsYou && (
            <>
              <button aria-label={t('tasks.card.delete')} className="icon-trash" style={iconBtn} onClick={() => {
                if (confirm(t(hasTable ? 'tasks.card.confirmDeleteData' : 'tasks.card.confirmDelete', { title: task.title }))) onDelete();
              }}>🗑</button>
              <a aria-label={t('tasks.card.edit')} href={`#compose/${task.id}`} style={{ ...iconBtn, textDecoration: 'none' }}>✎</a>
              <button aria-label={t('tasks.card.run')} style={iconBtn} onClick={() => onPlay()}>▶</button>
            </>
          )}
          {run && (
            <button aria-label={t('tasks.card.watch')} style={iconBtn} onClick={() => void watchRun(run.id)}>◉</button>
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
        {tn('count.rows', counts.rows)}
      </a>
      {counts.today > 0 ? ` · ${tn('tasks.card.newToday', counts.today)}` : ''}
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
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>{rich('tasks.gone.automation', { a: (c) => <a href="#">{c}</a> })}</p>;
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
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>{rich('tasks.gone.conversation', { a: (c) => <a href="#compose">{c}</a> })}</p>;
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
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>{rich('tasks.gone.table', { a: (c) => <a href="#">{c}</a> })}</p>;
  }
  if (table.taskId) {
    return <p className="prose" style={{ color: 'var(--ink-60)' }}>{rich('tasks.table.movedToAutomation', { a: (c) => <a href={`#automation/${table.taskId}/data`}>{c}</a> })}</p>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <a href="#" style={{ color: 'var(--ink-60)', textDecoration: 'none', alignSelf: 'flex-start' }}>{t('tasks.backHome')}</a>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
          <h1 className="h3" style={{ flex: '1 1 420px', lineHeight: 1.4 }}>{table.title}</h1>
          {done != null && (
            <a className="btn btn--outline" href={`#compose-from/${table.runId}/${done}`} style={{ textDecoration: 'none', flex: 'none' }}>{t('tasks.table.saveAsAutomation')}</a>
          )}
        </div>
        <span className="meta" style={{ color: 'var(--ink-60)' }}>{t('tasks.table.fromConversation')}</span>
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
const dayName = (d: number) => {
  const name = t(`schedule.day${d}` as Key);
  return name.charAt(0).toLocaleUpperCase(locale()) + name.slice(1);
};

interface Prefill {
  title: string;
  site: string;
  extraSites: string[];
  datasetId?: string; // the table a conversation collected
}

function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <span className="mono meta">{t(on ? 'tasks.on' : 'tasks.off')}</span>
      <button
        className={`toggle${on ? ' toggle--on' : ''}`}
        aria-pressed={on}
        aria-label={t('tasks.toggleAria', { label, state: t(on ? 'tasks.on' : 'tasks.off') })}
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
      setError(t('tasks.compose.needDescription'));
      return null;
    }
    let origin: string;
    try {
      origin = new URL(site.startsWith('http') ? site : `https://${site}`).origin;
    } catch {
      setError(t('tasks.compose.badSite'));
      return null;
    }
    const { origins: extraOrigins, bad } = parseOrigins(extra);
    if (bad.length > 0) {
      setError(t('tasks.compose.badSites', { list: bad.join(', ') }));
      return null;
    }
    const keySite = firstKeySite([origin, ...extraOrigins]);
    if (keySite) {
      setError(t('error.keySite', { site: keySite }));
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
      schedule: scheduled ? { days: daysFor(day, existing?.schedule?.days ?? []), time: time || '09:00' } : null,
      createdAt: existing?.createdAt ?? stored?.createdAt ?? Date.now(),
      lastRunAt: existing?.lastRunAt,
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
    if (collectOn && !confirmed) return setError(t('tasks.compose.confirmFirst'));
    const collect: TaskCollect | undefined = collectOn
      ? { enabled: true, datasetId, maxNewPerRun: stored?.collect?.maxNewPerRun ?? DEFAULT_COLLECT_LIMITS.maxNew }
      : undefined;
    setBusy(true);
    try {
      // Nobody will be there to allow a site when the run starts. Must come
      // before any other await: Chrome only asks right after a click.
      if (task.schedule && !(await chrome.permissions.request({ origins: taskOrigins(task).map(permissionPattern) }))) {
        setError(t('tasks.compose.scheduleAccess'));
        return;
      }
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
      <h2 className="h3" style={{ marginBottom: 18 }}>{isNew ? t('tasks.newAutomation') : t('tasks.compose.edit')}</h2>
      {prefill && (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 14px' }}>
          {t('tasks.compose.prefilled')}
        </p>
      )}
      <textarea
        className="textarea"
        style={{ marginBottom: 16 }}
        aria-label={t('tasks.compose.description')}
        placeholder={t('tasks.compose.placeholder')}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      {writeHint && readOnly && (
        <div className="alert" style={{ marginBottom: 14 }}>
          {t('tasks.compose.writeHint')}
        </div>
      )}
      <div className="setting-row">
        <span>{t('tasks.compose.startOn')}</span>
        <input className="input mono" style={{ width: 260, fontSize: 12 }} placeholder="https://" value={site} onChange={(e) => setSite(e.target.value)} aria-label={t('tasks.compose.startOnAria')} />
      </div>
      <div className="setting-row" style={{ alignItems: 'flex-start' }}>
        <span style={{ paddingTop: 8 }}>
          {t('tasks.compose.alsoAllowed')}
          <span className="meta" style={{ display: 'block', color: 'var(--ink-60)', maxWidth: '30ch' }}>
            {t('tasks.compose.alsoAllowedNote')}
          </span>
        </span>
        <textarea
          className="input mono"
          style={{ width: 260, fontSize: 12, height: 62, resize: 'vertical', padding: '8px 10px' }}
          placeholder="https://another.example.com"
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          aria-label={t('tasks.compose.alsoAllowedAria')}
        />
      </div>
      <div className="setting-row">
        <span>{t('tasks.compose.readOnly')}</span>
        <Toggle on={readOnly} label={t('tasks.compose.readOnly')} onChange={setReadOnly} />
      </div>

      {/* Collect data (approved canvas: "New automation with Collect data
          switched on" and "…with its columns confirmed"). */}
      <div style={{ padding: '12px 0', borderTop: '1px solid var(--rule)', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {t('tasks.compose.collect')}
            <InfoButton open={info} label={t('tasks.compose.collectInfo')} onClick={() => setInfo(!info)} />
          </span>
          <Toggle
            on={collectOn}
            label={t('tasks.compose.collect')}
            onChange={(on) => {
              setCollectOn(on);
              if (on && !confirmed) setInfo(true);
            }}
          />
        </div>
        {info && <p id="collect-info" className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>{collectInfoAutomation()}</p>}

        {collectOn && confirmed && !settingUp && (
          <div style={{ background: 'var(--wash)', borderRadius: 'var(--r-ctrl)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 500 }}>{tn('tasks.compose.columnsConfirmed', visible.length)}</span>
              <button style={linkButton} disabled={busy} onClick={() => void findColumns()}>{t('tasks.compose.changeColumns')}</button>
            </div>
            <div className="mono" style={{ fontSize: 12, whiteSpace: 'pre-wrap' }}>{visible.map((f) => f.name).join('  ')}</div>
            <div style={{ color: 'var(--ink-60)' }}>
              {rows > 0 && `${tn(stored?.draft || prefill?.datasetId ? 'tasks.compose.keptFirst' : 'tasks.compose.collectedSoFar', rows)} `}
              {t('tasks.compose.repeats', { key: keyName ?? t('tasks.compose.allValues'), cap })}
            </div>
          </div>
        )}

        {collectOn && settingUp && (
          <div role="status" style={{ borderLeft: '2px solid var(--ink)', background: 'var(--wash)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 500 }}>{t('tasks.compose.settingUp')}</div>
            <p className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>
              {setupRun?.state === 'paused:input'
                ? t('tasks.compose.chooseInPanel')
                : t('tasks.compose.finding')}
            </p>
            <div><button className="btn btn--outline" style={{ height: 30, padding: '0 12px' }} onClick={() => void watchRun(setupRun!.id)}>{t('tasks.compose.showPanel')}</button></div>
          </div>
        )}

        {collectOn && !confirmed && !settingUp && (
          <div role="status" style={{ borderLeft: '2px solid var(--ink)', background: 'var(--wash)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 500 }}>{t('tasks.compose.confirmBefore')}</div>
            <p className="prose" style={{ margin: 0, maxWidth: '62ch', color: 'var(--ink-60)', lineHeight: 1.65 }}>
              {t('tasks.compose.howSetupWorks')}
            </p>
            {setupRun && setupRun.state !== 'complete' && (
              <p className="prose" style={{ margin: 0, maxWidth: '62ch', lineHeight: 1.65 }}>
                {setupRun.error && !setupRun.error.startsWith('no-access:')
                  ? t('tasks.compose.lastTryError', { error: errorText(setupRun) })
                  : t('tasks.compose.lastTry')}
              </p>
            )}
            {restricted && (
              <p className="prose" style={{ margin: 0, maxWidth: '62ch', lineHeight: 1.65, paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
                {t('tasks.compose.restricted', { site: restricted })}
              </p>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
              <button className="btn btn--solid" style={{ height: 32, padding: '0 14px' }} disabled={busy} onClick={() => void findColumns()}>{t('tasks.compose.findColumns')}</button>
              <button className="btn btn--ghost" style={{ height: 32, padding: '0 12px' }} onClick={() => setCollectOn(false)}>{t('tasks.compose.collectOff')}</button>
            </div>
          </div>
        )}

        {!collectOn && existing?.collect?.recipe && (
          <p className="meta" style={{ margin: 0, color: 'var(--ink-60)' }}>
            {t('tasks.compose.collectOffNote')}
          </p>
        )}
      </div>

      <div className="setting-row">
        <span>{t('tasks.compose.maxSteps')}</span>
        <span className="stepper">
          <input
            className="mono" aria-label={t('tasks.compose.maxSteps')} type="number" min={1} max={200}
            value={maxSteps} onChange={(e) => setMaxSteps(Number(e.target.value))}
          />
        </span>
      </div>
      <div className="setting-row" style={{ borderBottom: scheduled ? undefined : '1px solid var(--rule)', marginBottom: scheduled ? 0 : 20 }}>
        <span>{t('tasks.compose.schedule')}</span>
        <Toggle on={scheduled} label={t('tasks.compose.schedule')} onChange={setScheduled} />
      </div>
      {scheduled && (
        <div style={{ marginBottom: 20, paddingBottom: 12, borderBottom: '1px solid var(--rule)' }}>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
            <select className="input" value={day} onChange={(e) => setDay(e.target.value as DayChoice)} aria-label={t('tasks.compose.days')}>
              <option value="every">{t('tasks.compose.everyDay')}</option>
              <option value="weekdays">{t('tasks.compose.weekdays')}</option>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={String(d)}>{dayName(d)}</option>)}
              {day === 'custom' && (
                <option value="custom">{(existing?.schedule?.days ?? []).map(dayName).join(', ')}</option>
              )}
            </select>
            <input className="input mono" style={{ width: 120 }} type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={t('tasks.compose.time')} />
          </div>
          <div style={{ background: 'var(--wash)', borderRadius: 'var(--r-ctrl)', padding: '12px 13px' }}>
            <p className="prose" style={{ color: 'var(--ink-60)', margin: '0 0 10px' }}>
              {t('tasks.compose.chromeOpen')}
            </p>
            <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>
              {t('tasks.compose.staysReadOnly')}
            </p>
          </div>
        </div>
      )}
      {error && <div className="alert" style={{ marginBottom: 14 }}>{error}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn btn--solid" style={{ padding: '0 18px' }} disabled={busy || (collectOn && !confirmed)} onClick={() => void save()}>{t('tasks.compose.save')}</button>
        <button className="btn btn--ghost" onClick={() => void cancel()}>{t('tasks.compose.cancel')}</button>
        {collectOn && !confirmed && <span style={{ color: 'var(--ink-60)' }}>{t('tasks.compose.confirmToSave')}</span>}
      </div>
    </>
  );
}
