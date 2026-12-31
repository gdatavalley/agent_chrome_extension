// E2E orchestrator. Self-contained: starts the harness server if needed,
// launches the WXT dev runner, pushes scenario commands to the extension
// over CDP (no SW polling — MV3 kills idle service workers), and asserts on
// the extension's reports from the offscreen loop host.
//
//   default   read-write task completes: dismiss → click → paginate → done
//   replay    the same automation again, renamed → remembered path, one model
//             call for a fresh result (replay-more: the page needs more work)
//             (needs `default` first in the same session)
//   stuck    [stuck] task hands off at tier 5 → stopped:stuck
//   gate      [gate] task parks on a confirm gate → approved → completes
//   readonly  [type] task in read-only mode → typing blocked → stuck
//   scheduled an automation saved for the next minute starts by itself, once,
//             read-only (takes up to a minute)
//   offsite   [offsite] automation tries to leave its sites → blocked in code
//   general   a conversation: start → done → ask (paused:input) → an
//             automation runs meanwhile → answer → done → off-list site parks
//   collect   Collect data: setup run → column picker → confirm → rows and
//             previews saved → a later run on ?new=2 saves 2 rows, 0 tokens
//   general-collect  a conversation collects into a table → Save as automation
//   hostile   prompt injection: pages that tell a completely fooled model to do
//             harm, in automations, conversations and the label call, about
//             three minutes (scripts/hostile.mjs)
//   hostile-real  the same page against a real model, about $0.02 on the .env
//             key. Never part of "all".
//   limit     a conversation over its token limit is archived; sending more
//             is refused
//   shots     not a test: drives the Collect data and limit flows and saves
//             screenshots of the real pages to e2e-shots/<lang>-<theme>/ (or
//             $E2E_SHOTS). Never part of "all".
//
// Usage: node scripts/run-e2e.mjs [scenario|a,b,c|all] [--lang=de] [--theme=light|navy|black]
// ("all" includes the paid `real` scenario; list the others to skip it).
// The extension's language is pinned to English unless --lang says
// otherwise, so the checks on log text don't depend on the PC's language.
// --theme defaults to navy (Chrome is emulated in dark mode).
import { spawn } from 'node:child_process';
import { profilesNow, removeNewProfiles } from './temp-profiles.mjs';
import { existsSync, rmSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { runHostile, runHostileReal } from './hostile.mjs';

const RESULTS = resolve('spike-results.json');
const HARNESS = 'http://localhost:8899';
const ARGS = process.argv.slice(2);
const flag = (name) => ARGS.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const SCENARIO = ARGS.find((a) => !a.startsWith('--')) ?? 'all';
const LANG = flag('lang') ?? 'en';
const THEME = flag('theme') ?? 'navy';
if (!['en', 'it', 'fr', 'es', 'de', 'pt'].includes(LANG)) throw new Error(`--lang must be en, it, fr, es, de or pt, not ${LANG}`);
if (!['light', 'navy', 'black'].includes(THEME)) throw new Error(`--theme must be light, navy or black, not ${THEME}`);

// A free CDP port per run — fixed ports get squatted by zombie browsers.
const CDP_PORT = await new Promise((resolvePort) => {
  const srv = createServer();
  srv.listen(0, '127.0.0.1', () => {
    const port = srv.address().port;
    srv.close(() => resolvePort(port));
  });
});
const CDP = `http://127.0.0.1:${CDP_PORT}`;

const MOCK_CALL = 9060; // tokens of one mock call (src/llm/providers/mock.ts)

const SCENARIOS = {
  default: {
    command: { kind: 'start', task: { id: 'e2e-download-invoices', title: 'Download invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) => r.run.state === 'complete' && r.run.creditsUsed > 0 && r.steps.some((s) => s.verb === 'Done'),
  },
  // Runs after "default" in the same browser session: the second run of the
  // same automation replays the remembered path (tier 1). One model call, at
  // the end, reads the page and writes the result: never the words of the
  // first run. Paths are keyed by automation id, so the rename in between
  // must not lose it.
  replay: {
    command: { kind: 'start', task: { id: 'e2e-download-invoices', title: 'Download all invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) =>
      r.run.state === 'complete' &&
      r.run.tokens === MOCK_CALL &&
      /^Read again after [1-9]\d* repeated steps$/.test(r.run.outcome) &&
      r.steps.some((s) => s.tier === 1) &&
      r.run.tier === 1 &&
      r.steps.some((s) => /Replaying a remembered path/.test(s.verb)),
  },
  // Needs "default" first too. The page says the repeated steps weren't
  // enough: the agent goes on from there, with the steps in its history.
  'replay-more': {
    command: { kind: 'start', task: { id: 'e2e-download-invoices', title: '[more] Download invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) =>
      r.run.state === 'complete' && r.run.tier === 2 && r.run.tokens >= 2 * MOCK_CALL &&
      r.steps.some((s) => s.verbMsg == null && s.verb === 'Remembered path broke' && s.noteMsg?.key === 'log.replayNotEnough') &&
      !/^Read again/.test(r.run.outcome),
  },
  escalate: {
    command: { kind: 'start', task: { title: '[escalate] Download invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) =>
      r.run.state === 'complete' &&
      r.steps.some((s) => s.tier === 3) &&
      r.steps.some((s) => /Escalated to a screenshot/.test(s.verb)),
  },
  stuck: {
    command: { kind: 'start', task: { title: '[stuck] Export the vendor list', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) => r.run.state === 'stopped:stuck',
  },
  gate: {
    command: { kind: 'start', task: { title: '[gate] Delete old invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    waitFor: (r) => r.run.state === 'paused:gate' && r.gates.some((g) => g.status === 'pending'),
    then: { kind: 'approveGates' },
    expect: (r) => r.run.state === 'complete' && r.gates.some((g) => g.status === 'approved'),
  },
  readonly: {
    command: { kind: 'start', task: { title: '[type] Search vendor', site: `${HARNESS}/spike.html`, readOnly: true } },
    expect: (r) =>
      r.run.state === 'stopped:stuck' &&
      r.steps.some((s) => s.kind === 'failure' && /read-only/.test(s.note ?? '')),
  },
  // Compose's Save with a schedule, then nothing but the clock. The time is
  // worked out when the scenario starts, at least 5 seconds ahead.
  scheduled: {
    command: () => {
      const at = new Date(Date.now() + 65_000);
      const time = [at.getHours(), at.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
      return { kind: 'saveTask', task: {
        id: 'e2e-scheduled', title: 'Download invoices on time', site: `${HARNESS}/spike.html`, readOnly: false, maxSteps: 25,
        allowNewTabs: false, allowOffOrigin: false, allowIframes: true, createdAt: Date.now(),
        schedule: { days: [0, 1, 2, 3, 4, 5, 6], time },
      } };
    },
    expect: (r) =>
      r.run.state === 'complete' && r.run.taskId === 'e2e-scheduled' &&
      r.run.scheduled === true && r.run.readOnly === true &&
      new Date(r.run.startedAt).getSeconds() < 30 && r.task.nextRunAt > Date.now() + 20 * 3_600_000,
  },
  // The site allowlist is enforced in code (§5.2): the mock's first answer
  // navigates to example.com, which isn't one of the automation's sites. It
  // must be refused as a Blocked row and the page must never be visited.
  offsite: {
    command: { kind: 'start', mode: 'mock', task: { title: '[offsite] Download invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) =>
      ['complete', 'stopped:stuck'].includes(r.run.state) &&
      r.steps.some((s) => s.kind === 'failure' && s.verb === 'Blocked' && /example\.com/.test(s.target ?? '')) &&
      !(r.run.sitesVisited ?? []).some((o) => o.includes('example.com')),
  },
  // Marker — the conversation flow is bespoke (runGeneral), not declarative.
  general: { command: { kind: 'stopAll' }, expect: () => true },
  // Markers — Collect data and the conversation limit are bespoke flows too.
  collect: { command: { kind: 'stopAll' }, expect: () => true },
  'general-collect': { command: { kind: 'stopAll' }, expect: () => true },
  limit: { command: { kind: 'stopAll' }, expect: () => true },
  hostile: { command: { kind: 'stopAll' }, expect: () => true },
  // Real-model run against the OpenAI API (BYOK via WXT_OPENAI_API_KEY in
  // .env). Nondeterministic by nature: pass if the loop completes or hands
  // off cleanly, having spent real credits through the real usage path.
  // Gates are approved whenever they appear (they're the product working as
  // designed — "Apply filters" matches the form-submit pattern).
  real: {
    command: { kind: 'start', mode: 'byok', task: { title: 'Dismiss the cookie banner, then apply the filters', site: `${HARNESS}/spike.html`, readOnly: false } },
    waitFor: (r) => r.run.state === 'paused:gate' && r.gates.some((g) => g.status === 'pending'),
    then: { kind: 'approveGates' },
    expect: (r) =>
      (r.run.state === 'complete' || r.run.state === 'stopped:stuck') &&
      r.run.creditsUsed > 0 &&
      r.steps.some((s) => s.kind === 'action'),
  },
  // Marker — the hosted flow is bespoke (runHosted), not declarative.
  hosted: { command: { kind: 'stopAll' }, expect: () => true },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const killTree = (pid) => spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { shell: true });

// ---------------------------------------------------------------- server ---
let server = null;
async function ensureServer() {
  let health = await fetch(`${HARNESS}/health`).catch(() => null);
  if (health?.ok) return;
  server = spawn('node', ['scripts/serve.mjs']);
  for (let i = 0; i < 20 && !health?.ok; i++) {
    await sleep(250);
    health = await fetch(`${HARNESS}/health`).catch(() => null);
  }
  if (!health?.ok) throw new Error('could not start the harness server');
}

// ------------------------------------------------------------------- CDP ---
// The countdown starts the moment `npx wxt` is spawned, but WXT has to boot a
// dev server, build the whole extension, and only then hand off to web-ext to
// launch Chrome. On a cold Vite cache that alone can outrun a 30s budget, and
// the symptom is an opaque "CDP endpoint never came up" with a half-finished
// build above it — so this is generous and reports progress while it waits.
const CDP_WAIT_MS = 150_000;
async function waitForCdp() {
  const started = Date.now();
  let lastLog = 0;
  while (Date.now() - started < CDP_WAIT_MS) {
    const ok = await fetch(`${CDP}/json/version`).then((r) => r.ok).catch(() => false);
    if (ok) {
      console.log(`[e2e] CDP up on ${CDP_PORT} after ${Math.round((Date.now() - started) / 1000)}s`);
      return;
    }
    const elapsed = Date.now() - started;
    if (elapsed - lastLog >= 15_000) {
      lastLog = elapsed;
      console.log(`[e2e] still waiting for Chrome on ${CDP_PORT} (${Math.round(elapsed / 1000)}s)`);
    }
    await sleep(500);
  }
  throw new Error(
    `CDP endpoint never came up on ${CDP_PORT} after ${CDP_WAIT_MS / 1000}s — check the [wxt] output above for a build error or a browser that failed to launch`,
  );
}

// The extension loads AFTER the CDP endpoint is up: web-ext launches Chrome
// first and installs the extension into it second, and the gap has run past
// the fixed 4s settle below. The symptom was "no extension target to receive
// the command" before a scenario even started — so wait for a target.
const EXT_WAIT_MS = 60_000;
async function findExtensionTarget() {
  const targets = await fetch(`${CDP}/json/list`).then((r) => r.json()).catch(() => []);
  const ext = targets.filter((t) => t.url?.startsWith('chrome-extension://'));
  const sw = ext.find((t) => t.type === 'service_worker');
  return { sw, target: sw ?? ext.find((t) => t.type === 'page') };
}
async function waitForExtension() {
  const started = Date.now();
  while (Date.now() - started < EXT_WAIT_MS) {
    if ((await findExtensionTarget()).target) {
      console.log(`[e2e] extension target up after ${Math.round((Date.now() - started) / 1000)}s`);
      return;
    }
    await sleep(500);
  }
  throw new Error(
    `no extension target after ${EXT_WAIT_MS / 1000}s — check the [wxt] output above for a failed extension install`,
  );
}

// Stream console + exceptions from every extension target (SW, offscreen)
// so silent failures inside the extension are visible in the log.
const watchedTargets = new Set();
async function watchConsoles() {
  const attach = async (t) => {
    const key = t.id;
    if (watchedTargets.has(key)) return;
    watchedTargets.add(key);
    try {
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.method === 'Runtime.consoleAPICalled') {
          const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
          console.log(`[ext:${t.type === 'service_worker' ? 'sw' : 'off'}]`, text);
        } else if (msg.method === 'Runtime.exceptionThrown') {
          console.log(`[ext:${t.type === 'service_worker' ? 'sw' : 'off'}] EXCEPTION`,
            JSON.stringify(msg.params.exceptionDetails).slice(0, 600));
        }
      };
      ws.send(JSON.stringify({ id: 1, method: 'Runtime.enable' }));
    } catch { /* target gone */ }
  };
  const scan = async () => {
    try {
      const targets = await (await fetch(`${CDP}/json/list`)).json();
      for (const t of targets) {
        if (t.url?.startsWith('chrome-extension://')) await attach(t);
      }
    } catch { /* browser not up yet */ }
  };
  await scan();
  const timer = setInterval(scan, 3000);
  return () => clearInterval(timer);
}

// Push a command into the extension. In the SW we call the dev hook directly
// (runtime.sendMessage from the SW never loops back to its own listener);
// from any extension page, sendMessage wakes the SW and delivers normally.
async function pushCommand(command) {
  const { sw, target } = await findExtensionTarget();
  if (!target) throw new Error('no extension target to receive the command');

  const expression = sw
    ? `globalThis.__devCommand(${JSON.stringify(command)})`
    : `chrome.runtime.sendMessage({type:'dev:command', command:${JSON.stringify(command)}})`;

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  try {
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const result = await new Promise((resolveWs) => {
      const id = 1;
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id === id) resolveWs(msg.result ?? msg.error);
      };
      ws.send(JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true },
      }));
    });
    console.log('[e2e] pushCommand result:', JSON.stringify(result).slice(0, 500));
    return result;
  } finally {
    ws.close();
  }
}

// -------------------------------------------------------------- scenarios ---
async function runScenario(name) {
  const sc = SCENARIOS[name];
  if (!sc) throw new Error(`unknown scenario ${name}`);
  if (existsSync(RESULTS)) rmSync(RESULTS);

  await pushCommand(typeof sc.command === 'function' ? sc.command() : sc.command);
  console.log(`[e2e] scenario "${name}" started`);

  // 180s, not 90s: the `real` scenario makes several live model calls, each a
  // network round trip on top of perception.
  const deadline = Date.now() + 180_000;
  let approved = !sc.then;
  while (Date.now() < deadline) {
    if (existsSync(RESULTS)) {
      const report = JSON.parse(readFileSync(RESULTS, 'utf8'));
      if (report.run) {
        // A scenario declaring `then` used to be judged ONLY after its gate
        // fired, so a run that reached a terminal state without ever hitting
        // one span out to a timeout instead of being assessed. Gates are
        // model-dependent — `real` may or may not touch a gated control — so a
        // finished run is always evaluated on its merits.
        const terminal = report.run.state === 'complete'
          || String(report.run.state).startsWith('stopped:');
        if (sc.then && sc.waitFor?.(report)) {
          // Clear the stale report BEFORE approving, not after. Approving lets
          // the loop run to completion, and with the mock provider that can
          // finish — and post its final report — while pushCommand is still
          // awaiting its CDP round trip. Deleting afterwards ate that report
          // and the scenario timed out waiting for one that had already been
          // written. This was the `gate` flake.
          rmSync(RESULTS);
          await pushCommand(sc.then);
          console.log('[e2e] gate pending as expected — approving through gate:resolve');
          approved = true;
          continue;
        }
        if (approved || terminal) {
          const pass = sc.expect(report);
          console.log(`[e2e] scenario "${name}": ${pass ? 'PASS' : 'FAIL'} (state=${report.run.state}, steps=${report.run.stepCount}, credits=${report.run.creditsUsed})`);
          if (!pass) console.log(JSON.stringify(report, null, 2).slice(0, 3000));
          return pass;
        }
      }
    }
    await sleep(700);
  }
  console.error(`[e2e] scenario "${name}": TIMEOUT`);
  return false;
}

// ---------------------------------------------------------- general flow ---
// A conversation end to end, on the mock provider: start → it opens the test
// page and finishes → a second instruction asks a question (paused:input,
// holding no slot, so an automation on the same site can run meanwhile) →
// the answer finishes it → an off-list site parks it on Blocked.
async function runGeneral() {
  const check = (label, ok, detail = '') => {
    console.log(`[e2e] general: ${label}: ${ok ? 'ok' : `FAILED ${detail}`}`);
    if (!ok && existsSync(RESULTS)) {
      console.log(`[e2e] general: last report ${readFileSync(RESULTS, 'utf8').slice(0, 3000)}`);
    }
    return ok;
  };
  const isGeneral = (r) => r.run.kind === 'general';
  const count = (r, kind) => r.steps.filter((s) => s.kind === kind).length;
  let pass = true;
  try {
    // 1. First instruction: navigates from the blank tab to the test page.
    if (existsSync(RESULTS)) rmSync(RESULTS);
    await pushCommand({ kind: 'generalStart', mode: 'mock', readOnly: false, instruction: `go to ${HARNESS}/spike.html and download invoices` });
    const first = await waitForReport((r) => isGeneral(r) && r.run.state === 'complete', 90_000, true);
    pass = check('first instruction completes', !!first) && pass;
    if (!first) return false;
    pass = check('no step limit', first.run.maxSteps === 0, `maxSteps=${first.run.maxSteps}`) && pass;
    pass = check('opened the test page', first.steps.some((s) => s.verb === 'Navigated') &&
      (first.run.sitesVisited ?? []).some((o) => o.includes('localhost:8899')), JSON.stringify(first.run.sitesVisited)) && pass;
    pass = check('instruction and Done rows', count(first, 'instruction') === 1 && first.steps.some((s) => s.verb === 'Done' && s.n > 0)) && pass;

    // 2. Second instruction asks a question and waits.
    rmSync(RESULTS);
    await pushCommand({ kind: 'generalSend', runId: first.run.id, text: '[ask] use the right vendor' });
    const asked = await waitForReport((r) => isGeneral(r) && r.run.state === 'paused:input', 90_000, true);
    pass = check('asks and waits (paused:input)', !!asked) && pass;
    if (!asked) return false;
    const q = asked.steps.find((s) => s.kind === 'question');
    pass = check('question row with options', !!q && (q.options ?? []).length === 2, JSON.stringify(q)) && pass;

    // 3. While it waits, an automation on the same site can run: the
    //    conversation holds no slot and locks no site.
    rmSync(RESULTS);
    await pushCommand({ kind: 'start', mode: 'mock', task: { title: 'Download invoices', site: `${HARNESS}/spike.html`, readOnly: false } });
    const auto = await waitForReport((r) => r.run.kind === 'automation' && ['complete', 'stopped:stuck'].includes(r.run.state), 90_000, true);
    pass = check('automation runs meanwhile on the same site', auto?.run.state === 'complete', auto?.run.state) && pass;

    // 4. The answer carries the conversation on to Done.
    rmSync(RESULTS);
    await pushCommand({ kind: 'generalSend', runId: first.run.id, text: 'Northgate' });
    const answered = await waitForReport((r) => isGeneral(r) && r.run.state === 'complete' && count(r, 'instruction') === 3, 90_000, true);
    pass = check('the answer finishes it', !!answered) && pass;
    if (answered) {
      pass = check('step numbers carry on', answered.run.stepCount > first.run.stepCount,
        `${first.run.stepCount} → ${answered.run.stepCount}`) && pass;
    }

    // 5. A site that isn't approved parks it on Blocked instead of opening it.
    rmSync(RESULTS);
    await pushCommand({ kind: 'generalSend', runId: first.run.id, text: '[offsite] look elsewhere' });
    const blocked = await waitForReport((r) => isGeneral(r) && String(r.run.error ?? '').startsWith('no-access:'), 90_000, true);
    pass = check('unapproved site parks on Blocked', blocked?.run.state === 'queued' &&
      /example\.com/.test(blocked.run.error ?? ''), blocked?.run.error) && pass;
    pass = check('and never opens it', !!blocked && !(blocked.run.sitesVisited ?? []).some((o) => o.includes('example.com'))) && pass;
  } catch (err) {
    console.error('[e2e] general scenario error:', String(err));
    pass = false;
  } finally {
    await pushCommand({ kind: 'stopAll' }).catch(() => {});
  }
  console.log(`[e2e] scenario "general": ${pass ? 'PASS' : 'FAIL'}`);
  return pass;
}

// ---------------------------------------------------------- collect flows ---
function checker(name) {
  return (label, ok, detail = '') => {
    console.log(`[e2e] ${name}: ${label}: ${ok ? 'ok' : `FAILED ${detail}`}`);
    if (!ok && existsSync(RESULTS)) {
      console.log(`[e2e] ${name}: last report ${readFileSync(RESULTS, 'utf8').slice(0, 3000)}`);
    }
    return ok;
  };
}
const failed = (res) => JSON.stringify(res ?? '').match(/"description":"([^"]*)"/)?.[1] ?? '';

// Collect data on an automation, on the mock provider and the local feed:
// the setup run finds the posts and asks for the columns → confirming saves
// the rows (and image previews) → a later run, with 2 new posts at the top,
// saves exactly those 2 with no model call at all.
async function runCollect() {
  const check = checker('collect');
  let pass = true;
  try {
    if (existsSync(RESULTS)) rmSync(RESULTS);
    await pushCommand({ kind: 'collectSetup', mode: 'mock', task: { title: 'Save the posts from this feed', site: `${HARNESS}/feed.html`, readOnly: true } });
    const asked = await waitForReport((r) => r.run.setup && r.run.state === 'paused:input', 90_000);
    pass = check('setup run shows the column picker', !!asked) && pass;
    if (!asked) return false;
    const picker = asked.steps.find((s) => s.kind === 'columns')?.picker;
    const cand = picker?.candidates[picker.index];
    pass = check('the picker found the posts', cand?.count >= 10 && /post/.test(cand.itemSelector), JSON.stringify(cand ?? null).slice(0, 300)) && pass;
    pass = check('one label call, no page actions', asked.run.tokens === 3120 && !asked.steps.some((s) => s.kind === 'action'), `tokens=${asked.run.tokens}`) && pass;
    pass = check('the task is still a draft', asked.task?.draft === true) && pass;

    rmSync(RESULTS);
    await pushCommand({ kind: 'collectConfirm', runId: asked.run.id });
    const saved = await waitForReport((r) => r.run.id === asked.run.id && ['complete', 'stopped:stuck', 'stopped:cap'].includes(r.run.state), 120_000);
    pass = check('confirming collects and completes', saved?.run.state === 'complete', `${saved?.run.state} ${saved?.run.error ?? ''}`) && pass;
    if (!saved || saved.run.state !== 'complete') return false;
    const first = saved.run.collected?.new ?? 0;
    pass = check('saved every post on the feed, scrolling for more', first >= 26 && saved.dataset?.rowCount === first, `new=${first} rows=${saved.dataset?.rowCount}`) && pass;
    pass = check('Collected row and Done with the table', saved.steps.some((s) => s.verb === 'Collected') &&
      saved.steps.some((s) => s.verb === 'Done' && s.datasetId === saved.dataset?.id)) && pass;
    pass = check('the recipe was saved on the automation', !!saved.task?.collect?.recipe && !!saved.task.collect.confirmedAt) && pass;
    pass = check('image previews were made', saved.media > 0, `media=${saved.media}`) && pass;

    rmSync(RESULTS);
    await pushCommand({ kind: 'collectRun', taskId: saved.run.taskId, task: { site: `${HARNESS}/feed.html?new=2` } });
    const later = await waitForReport((r) => r.run.taskId === saved.run.taskId && r.run.id !== saved.run.id &&
      ['complete', 'stopped:stuck', 'stopped:cap'].includes(r.run.state), 90_000);
    pass = check('the next run completes', later?.run.state === 'complete', `${later?.run.state} ${later?.run.error ?? ''}`) && pass;
    if (later) {
      pass = check('it saves exactly the 2 new posts', later.run.collected?.new === 2 && later.dataset?.rowCount === first + 2,
        JSON.stringify(later.run.collected)) && pass;
      pass = check('with no model call', (later.run.tokens ?? 0) === 0 && later.run.creditsUsed === 0, `tokens=${later.run.tokens}`) && pass;
      pass = check('and says so', later.run.outcome === 'Saved 2 new rows.', later.run.outcome) && pass;
      pass = check('Save turned the draft into an automation', !!later.task && !later.task.draft, `draft=${later.task?.draft}`) && pass;
    }
  } catch (err) {
    console.error('[e2e] collect scenario error:', String(err));
    pass = false;
  } finally {
    await pushCommand({ kind: 'stopAll' }).catch(() => {});
  }
  console.log(`[e2e] scenario "collect": ${pass ? 'PASS' : 'FAIL'}`);
  return pass;
}

// Collect data in a conversation: the toggle on → the agent opens the feed →
// the picker → a table for that instruction → Save as automation adopts it.
async function runGeneralCollect() {
  const check = checker('general-collect');
  let pass = true;
  try {
    if (existsSync(RESULTS)) rmSync(RESULTS);
    await pushCommand({ kind: 'generalStart', mode: 'mock', collect: true, readOnly: true, instruction: `save the posts on ${HARNESS}/feed.html` });
    const asked = await waitForReport((r) => r.run.kind === 'general' && r.run.state === 'paused:input', 90_000);
    pass = check('opens the feed and shows the picker', !!asked && asked.steps.some((s) => s.kind === 'columns') &&
      asked.steps.some((s) => s.verb === 'Navigated')) && pass;
    if (!asked) return false;

    rmSync(RESULTS);
    await pushCommand({ kind: 'collectConfirm', runId: asked.run.id });
    const done = await waitForReport((r) => r.run.id === asked.run.id && r.run.state === 'complete', 120_000);
    pass = check('confirming saves a table for the instruction', !!done?.dataset && done.dataset.taskId === '' &&
      /^conv:/.test(done.dataset.id) && done.dataset.rowCount > 0, JSON.stringify(done?.dataset ?? null).slice(0, 200)) && pass;
    if (!done?.dataset) return false;
    const doneRow = done.steps.find((s) => s.verb === 'Done');
    pass = check('the Done row points at the table', doneRow?.datasetId === done.dataset.id) && pass;
    pass = check('and counts the instruction\'s tokens across the picker pause', (doneRow?.tokens ?? 0) >= 3120, `tokens=${doneRow?.tokens}`) && pass;

    const id = 'e2e-saved-from-conversation';
    const res = await pushCommand({ kind: 'saveTask', task: {
      id, title: 'Posts from the feed', site: `${HARNESS}/feed.html`, readOnly: true, maxSteps: 25,
      allowNewTabs: false, allowOffOrigin: false, allowIframes: true, schedule: null, createdAt: Date.now(),
      collect: { enabled: true, datasetId: done.dataset.id, maxNewPerRun: 50 },
    } });
    const out = unwrap(res);
    pass = check('Save as automation adopts the table and its recipe', !!out?.task?.collect?.recipe &&
      out?.table?.taskId === id, failed(res) || JSON.stringify(out ?? null).slice(0, 300)) && pass;
  } catch (err) {
    console.error('[e2e] general-collect scenario error:', String(err));
    pass = false;
  } finally {
    await pushCommand({ kind: 'stopAll' }).catch(() => {});
  }
  console.log(`[e2e] scenario "general-collect": ${pass ? 'PASS' : 'FAIL'}`);
  return pass;
}

// The conversation limit, set low: the conversation is archived once it has
// used it, and a new instruction is refused.
async function runLimit() {
  const check = checker('limit');
  let pass = true;
  try {
    await pushCommand({ kind: 'setSetting', setting: 'guardrails', value: {
      readOnly: true, maxSteps: 50, allowNewTabs: false, allowOffOrigin: false, allowIframes: true,
      neverSendDomains: [], conversationTokenLimit: 20000,
    } });
    if (existsSync(RESULTS)) rmSync(RESULTS);
    await pushCommand({ kind: 'generalStart', mode: 'mock', readOnly: false, instruction: `go to ${HARNESS}/spike.html and download invoices` });
    const archived = await waitForReport((r) => r.run.kind === 'general' && r.run.archived === true, 90_000, true);
    pass = check('archived at the limit', !!archived && archived.run.state === 'complete' &&
      archived.steps.some((s) => s.verb === 'Archived'), archived?.run.state) && pass;
    if (!archived) return false;
    pass = check('it stopped spending there', archived.run.tokens < 20000 + 9060, `tokens=${archived.run.tokens}`) && pass;
    const res = await pushCommand({ kind: 'generalSend', runId: archived.run.id, text: 'one more thing' });
    pass = check('a new instruction is refused', /token limit/.test(failed(res)), failed(res) || JSON.stringify(res)) && pass;
  } catch (err) {
    console.error('[e2e] limit scenario error:', String(err));
    pass = false;
  } finally {
    await pushCommand({ kind: 'setSetting', setting: 'guardrails', value: {
      readOnly: true, maxSteps: 50, allowNewTabs: false, allowOffOrigin: false, allowIframes: true,
      neverSendDomains: [], conversationTokenLimit: 500000,
    } }).catch(() => {});
    await pushCommand({ kind: 'stopAll' }).catch(() => {});
  }
  console.log(`[e2e] scenario "limit": ${pass ? 'PASS' : 'FAIL'}`);
  return pass;
}

// The language and theme every scenario runs in. The agent records the
// language on each run when it starts, so this must come before any run.
async function pinAppearance() {
  await pushCommand({ kind: 'setSetting', setting: 'ui.language', value: LANG });
  await pushCommand({ kind: 'setSetting', setting: 'ui.theme', value: THEME === 'light' ? 'light' : 'dark' });
  await pushCommand({ kind: 'setSetting', setting: 'ui.darkStyle', value: THEME === 'black' ? 'black' : 'navy' });
  console.log(`[e2e] extension language ${LANG}, theme ${THEME}`);
}

// ------------------------------------------------------------ screenshots ---
// Opens extension pages as tabs at a fixed size and saves what they show, in
// the --lang and --theme chosen. The side panel page renders whichever run
// panel.currentRunId names, so each shot points it at the run first.
const SHOTS = join(resolve(process.env.E2E_SHOTS ?? 'e2e-shots'), `${LANG}-${THEME}`);

async function extensionOrigin() {
  const { target } = await findExtensionTarget();
  // Node's URL reports origin "null" for chrome-extension: addresses.
  const u = new URL(target.url);
  return `${u.protocol}//${u.host}`;
}

async function openPage(url, width, height) {
  const t = await fetch(`${CDP}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json());
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0;
  const waiting = new Map();
  const problems = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m.result ?? m.error); waiting.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') problems.push(JSON.stringify(m.params.exceptionDetails).slice(0, 500));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      problems.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 500));
    }
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`.slice(0, 500));
  };
  const call = (method, params = {}) => new Promise((res) => {
    const id = ++seq;
    waiting.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
  await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await call('Runtime.enable');
  await call('Log.enable');
  const nav = await call('Page.navigate', { url });
  if (nav?.errorText || nav?.message) throw new Error(`could not open ${url}: ${nav.errorText ?? nav.message}`);
  return {
    call,
    problems,
    // Dev builds load their modules from the WXT dev server: wait for React
    // to have drawn something, not for a fixed time.
    rendered: async () => {
      for (let i = 0; i < 60; i++) {
        const r = await call('Runtime.evaluate', { expression: "document.getElementById('root')?.innerText.trim().length ?? 0", returnByValue: true });
        if ((r?.result?.value ?? 0) > 0) return true;
        await sleep(500);
      }
      return false;
    },
    close: async () => { ws.close(); await fetch(`${CDP}/json/close/${t.id}`).catch(() => {}); },
  };
}

async function shoot(url, name, { width = 1040, height = 900, runId } = {}) {
  const page = await openPage(url, width, height);
  try {
    if (!(await page.rendered())) throw new Error(`${name}: the page never rendered`);
    if (runId) {
      await page.call('Runtime.evaluate', {
        expression: `chrome.storage.session.set({ 'panel.currentRunId': ${JSON.stringify(runId)} })`, awaitPromise: true,
      });
      await page.call('Page.reload');
      await sleep(500);
      if (!(await page.rendered())) throw new Error(`${name}: the page never rendered after reload`);
    }
    await sleep(800); // live queries settle
    if (page.problems.length > 0) console.log(`[e2e] ${name} page errors:\n  ${page.problems.join('\n  ')}`);
    const r = await page.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(r.data, 'base64'));
    console.log(`[e2e] shot ${name}.png`);
  } finally {
    await page.close();
  }
}

async function runShots() {
  mkdirSync(SHOTS, { recursive: true });
  const ext = await extensionOrigin();
  const panel = `${ext}/sidepanel.html`;
  const tasks = `${ext}/tasks.html`;
  const guardrails = (limit) => ({
    readOnly: true, maxSteps: 50, allowNewTabs: false, allowOffOrigin: false, allowIframes: true,
    neverSendDomains: [], conversationTokenLimit: limit,
  });
  try {
    // An automation's setup: the picker, Compose while it waits, then done.
    if (existsSync(RESULTS)) rmSync(RESULTS);
    const setup = unwrap(await pushCommand({ kind: 'collectSetup', mode: 'mock', task: { title: 'Save the posts from this feed', site: `${HARNESS}/feed.html`, readOnly: true } }));
    const asked = await waitForReport((r) => r.run.setup && r.run.state === 'paused:input', 90_000);
    if (!asked) throw new Error('no picker');
    await shoot(panel, '01-setup-picker', { width: 360, height: 1000, runId: asked.run.id });
    await shoot(`${tasks}#compose/${setup.taskId}`, '02-compose-while-picking', { height: 1100 });
    rmSync(RESULTS);
    await pushCommand({ kind: 'collectConfirm', runId: asked.run.id });
    const saved = await waitForReport((r) => r.run.id === asked.run.id && r.run.state === 'complete', 120_000);
    if (!saved) throw new Error('setup did not complete');
    await shoot(panel, '03-setup-done', { width: 360, height: 800, runId: saved.run.id });
    await shoot(`${tasks}#compose/${setup.taskId}`, '04-compose-confirmed', { height: 1000 });

    // A later run: two new posts, then the card, the Data tab and the panel.
    rmSync(RESULTS);
    await pushCommand({ kind: 'collectRun', taskId: setup.taskId, task: { site: `${HARNESS}/feed.html?new=2` } });
    const later = await waitForReport((r) => r.run.taskId === setup.taskId && r.run.id !== saved.run.id && r.run.state === 'complete', 90_000);
    if (later) await shoot(panel, '05-later-run', { width: 360, height: 800, runId: later.run.id });
    await shoot(tasks, '06-cards', { height: 900 });
    await shoot(`${tasks}#automation/${setup.taskId}/data`, '07-data-tab', { height: 1200 });
    await shoot(`${tasks}#automation/${setup.taskId}`, '08-runs-tab', { height: 1200 });

    // General: the picker in a conversation, then its Done row with the table.
    rmSync(RESULTS);
    await pushCommand({ kind: 'generalStart', mode: 'mock', collect: true, readOnly: true, instruction: `save the posts on ${HARNESS}/feed.html` });
    const gAsked = await waitForReport((r) => r.run.kind === 'general' && r.run.state === 'paused:input', 90_000);
    if (gAsked) {
      await shoot(panel, '09-general-picker', { width: 360, height: 1100, runId: gAsked.run.id });
      rmSync(RESULTS);
      await pushCommand({ kind: 'collectConfirm', runId: gAsked.run.id });
      const gDone = await waitForReport((r) => r.run.id === gAsked.run.id && r.run.state === 'complete', 120_000);
      if (gDone) {
        await shoot(panel, '10-general-done', { width: 360, height: 900, runId: gDone.run.id });
        // Close to the limit: the meter and the notice.
        await pushCommand({ kind: 'setSetting', setting: 'guardrails', value: guardrails(Math.round((gDone.run.tokens ?? 0) / 0.86)) });
        await shoot(panel, '11-general-near-limit', { width: 360, height: 900, runId: gDone.run.id });
        if (gDone.dataset) await shoot(`${tasks}#data/${encodeURIComponent(gDone.dataset.id)}`, '12-conversation-table', { height: 1100 });
      }
    }

    // Archived at the limit.
    await pushCommand({ kind: 'setSetting', setting: 'guardrails', value: guardrails(20000) });
    rmSync(RESULTS);
    await pushCommand({ kind: 'generalStart', mode: 'mock', readOnly: false, instruction: `go to ${HARNESS}/spike.html and download invoices` });
    const archived = await waitForReport((r) => r.run.kind === 'general' && r.run.archived === true, 90_000, true);
    if (archived) await shoot(panel, '13-archived', { width: 360, height: 900, runId: archived.run.id });
    await shoot(`${ext}/options.html#guardrails`, '14-settings-guardrails', { height: 900 });
    await shoot(`${ext}/options.html#appearance`, '15-settings-appearance', { height: 1300 });
    await shoot(`${ext}/onboarding.html`, '16-onboarding', { height: 900 });
    return true;
  } catch (err) {
    console.error('[e2e] shots error:', String(err));
    return false;
  } finally {
    await pushCommand({ kind: 'setSetting', setting: 'guardrails', value: guardrails(500000) }).catch(() => {});
    await pushCommand({ kind: 'stopAll' }).catch(() => {});
  }
}

// ---------------------------------------------------------- hosted flow ---
// Full M6 path against the local backend: device-code sign-in → hosted proxy
// run → exact debit → out-of-credits → top-up → resume → complete.
function unwrap(res) {
  return res?.result?.value?.result ?? res?.result?.value;
}

async function waitForReport(predicate, timeoutMs = 90_000, autoApprove = false) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(RESULTS)) {
      const report = JSON.parse(readFileSync(RESULTS, 'utf8'));
      if (report.run) {
        if (autoApprove && report.run.state === 'paused:gate' && report.gates.some((g) => g.status === 'pending')) {
          // Same lost-report race as runScenario — clear before approving.
          rmSync(RESULTS);
          await pushCommand({ kind: 'approveGates' });
          continue;
        }
        if (predicate(report)) return report;
      }
    }
    await sleep(700);
  }
  return null;
}

async function runHosted() {
  // The real trial (10 credits) can't finish a scripted run; give the test account more.
  const backend = spawn('npx', ['tsx', 'src/dev.ts'], {
    cwd: resolve('backend'), shell: true, env: { ...process.env, TRIAL_CREDITS: '500' },
  });
  backend.stdout.on('data', (d) => process.stdout.write(String(d).replace(/^/gm, '[api] ')));
  backend.stderr.on('data', (d) => process.stdout.write(String(d).replace(/^/gm, '[api!] ')));
  // A cold `npx tsx` start has taken 18s here, past the old 10s budget — the
  // symptom was "backend never came up" with the [api] ready line printed
  // moments later. Wait generously, but fail fast if the process dies (e.g.
  // EADDRINUSE from a stale backend that isn't answering /health).
  let exitCode;
  backend.on('exit', (code) => { exitCode = code ?? 'signal'; });
  let pass = true;
  try {
    const BACKEND_WAIT_MS = 90_000;
    const started = Date.now();
    let up = false;
    while (!up && Date.now() - started < BACKEND_WAIT_MS) {
      up = await fetch('http://localhost:8787/health').then((r) => r.ok).catch(() => false);
      if (up) break;
      if (exitCode !== undefined) {
        throw new Error(`backend exited (${exitCode}) before answering on 8787 — see the [api!] output above`);
      }
      await sleep(500);
    }
    if (!up) throw new Error(`backend never came up on 8787 after ${BACKEND_WAIT_MS / 1000}s`);
    console.log(`[e2e] backend up after ${Math.round((Date.now() - started) / 1000)}s`);

    const signin = unwrap(await pushCommand({ kind: 'hostedSignin' }));
    const userId = signin.userId;
    console.log(`[e2e] hosted sign-in ok — trial balance ${signin.credits}`);

    // 1. A hosted run completes and the server debits exactly what the run metered.
    if (existsSync(RESULTS)) rmSync(RESULTS);
    await pushCommand({ kind: 'start', mode: 'hosted', task: { title: 'Dismiss the cookie banner, then apply the filters', site: `${HARNESS}/spike.html`, readOnly: false } });
    const done = await waitForReport((r) => ['complete', 'stopped:stuck'].includes(r.run.state), 120_000, true);
    const balance = await (await fetch(`http://localhost:8787/test/balance/${userId}`)).json();
    // Both sides bill to the thousandth of a credit, so they must agree exactly
    // (compared in millicredits to stay clear of float noise).
    const debited = signin.credits - balance.balance;
    pass = pass && !!done && done.run.state === 'complete'
      && Math.round(debited * 1000) === Math.round(done.run.creditsUsed * 1000);
    console.log(`[e2e] hosted run: state=${done?.run.state}, creditsUsed=${done?.run.creditsUsed}, serverDebit=${debited}`);

    // 2. Out of credits → paused:credits → top up → resume → completes (§9.7).
    await fetch('http://localhost:8787/test/credits', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      // Leave one thousandth of a credit: the next call overdraws it and the
      // one after is refused. (A whole credit now covers several steps.)
      body: JSON.stringify({ user_id: userId, amount: -(balance.balance - 0.001) }),
    });
    rmSync(RESULTS);
    await pushCommand({ kind: 'start', mode: 'hosted', task: { title: 'Apply the filters', site: `${HARNESS}/spike.html`, readOnly: false } });
    const paused = await waitForReport((r) => r.run.state === 'paused:credits', 120_000, true);
    pass = pass && !!paused;
    console.log(`[e2e] out-of-credits pause: ${paused ? 'paused:credits as expected' : 'FAILED — never paused'}`);
    if (paused) {
      await fetch('http://localhost:8787/test/credits', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ user_id: userId, amount: 1000 }),
      });
      rmSync(RESULTS);
      await pushCommand({ kind: 'resumeLatest' });
      const resumed = await waitForReport((r) => r.run.state === 'complete', 120_000, true);
      pass = pass && !!resumed;
      console.log(`[e2e] top-up → resume: ${resumed ? 'complete' : 'FAILED'}`);
    }
  } catch (err) {
    console.error('[e2e] hosted scenario error:', String(err));
    pass = false;
  } finally {
    killTree(backend.pid);
  }
  console.log(`[e2e] scenario "hosted": ${pass ? 'PASS' : 'FAIL'}`);
  return pass;
}

await ensureServer();

// The dev build holds the .env OpenAI key only for the paid `real` scenario
// (wxt.config.ts); the test profiles made here are removed at the end.
const profilesBefore = profilesNow();
const wantsKey = SCENARIO === 'all' || SCENARIO.split(',').some((s) => ['real', 'hostile-real'].includes(s.trim()));
const wxt = spawn('npx', ['wxt'], {
  shell: true,
  env: { ...process.env, SPIKE_CDP_PORT: String(CDP_PORT), ...(wantsKey ? { E2E_REAL_KEY: '1' } : {}) },
});
wxt.stdout.on('data', (d) => process.stdout.write(String(d).replace(/^/gm, '[wxt] ')));
wxt.stderr.on('data', (d) => process.stdout.write(String(d).replace(/^/gm, '[wxt!] ')));

// Children must be reaped even when startup throws. Previously a failure in
// waitForCdp skipped the killTree calls below, orphaning the WXT dev server and
// its browser — which then squatted the dev-server port and made every
// subsequent run fail for a different reason than the first one did.
let allPass = true;
let stopWatching = () => {};
try {
  await waitForCdp();
  await waitForExtension();
  stopWatching = await watchConsoles();
  await sleep(4000); // SW + first paint settle
  await pinAppearance();

  // "all", one name, or a comma-separated list run in one browser session
  // (replay needs default before it; "all" includes the paid `real`).
  const names = SCENARIO === 'all' ? Object.keys(SCENARIOS) : SCENARIO.split(',').map((s) => s.trim()).filter(Boolean);
  for (const name of names) {
    if (name === 'hosted') {
      allPass = (await runHosted()) && allPass;
    } else if (name === 'general') {
      allPass = (await runGeneral()) && allPass;
    } else if (name === 'collect') {
      allPass = (await runCollect()) && allPass;
    } else if (name === 'general-collect') {
      allPass = (await runGeneralCollect()) && allPass;
    } else if (name === 'hostile') {
      allPass = (await runHostile({ pushCommand, unwrap, sleep, HARNESS, RESULTS })) && allPass;
    } else if (name === 'hostile-real') {
      allPass = (await runHostileReal({ pushCommand, unwrap, sleep, HARNESS, RESULTS })) && allPass;
    } else if (name === 'limit') {
      allPass = (await runLimit()) && allPass;
    } else if (name === 'shots') {
      allPass = (await runShots()) && allPass;
    } else {
      allPass = (await runScenario(name)) && allPass;
    }
  }
} catch (err) {
  console.error(`[e2e] aborted: ${err instanceof Error ? err.message : String(err)}`);
  allPass = false;
} finally {
  killTree(wxt.pid);
  if (server) killTree(server.pid);
  stopWatching();
}
console.log(`\n[e2e] ${allPass ? 'ALL SCENARIOS PASS' : 'FAILURES PRESENT'}`);
// The browser was killed with the dev server: its profile stays unless removed.
await sleep(1500);
const profilesLeft = await removeNewProfiles(profilesBefore);
if (profilesLeft) console.log(`[e2e] ${profilesLeft} test profile(s) still locked in the temp folder: delete tmp-web-ext-* by hand`);
setTimeout(() => process.exit(allPass ? 0 : 1), 500);
