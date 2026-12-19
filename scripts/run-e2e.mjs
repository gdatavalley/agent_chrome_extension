// E2E orchestrator. Self-contained: starts the harness server if needed,
// launches the WXT dev runner, pushes scenario commands to the extension
// over CDP (no SW polling — MV3 kills idle service workers), and asserts on
// the extension's reports from the offscreen loop host.
//
//   default   read-write task completes: dismiss → click → paginate → done
//   replay    the same automation again, renamed → remembered path, 0 credits
//             (needs `default` first in the same session)
//   stuck    [stuck] task hands off at tier 5 → stopped:stuck
//   gate      [gate] task parks on a confirm gate → approved → completes
//   readonly  [type] task in read-only mode → typing blocked → stuck
//   offsite   [offsite] automation tries to leave its sites → blocked in code
//   general   a conversation: start → done → ask (paused:input) → an
//             automation runs meanwhile → answer → done → off-list site parks
//
// Usage: node scripts/run-e2e.mjs [scenario|a,b,c|all]   ("all" includes the
// paid `real` scenario; list the others to skip it)
import { spawn } from 'node:child_process';
import { existsSync, rmSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'node:net';

const RESULTS = resolve('spike-results.json');
const HARNESS = 'http://localhost:8899';
const SCENARIO = process.argv[2] ?? 'all';

// A free CDP port per run — fixed ports get squatted by zombie browsers.
const CDP_PORT = await new Promise((resolvePort) => {
  const srv = createServer();
  srv.listen(0, '127.0.0.1', () => {
    const port = srv.address().port;
    srv.close(() => resolvePort(port));
  });
});
const CDP = `http://127.0.0.1:${CDP_PORT}`;

const SCENARIOS = {
  default: {
    command: { kind: 'start', task: { id: 'e2e-download-invoices', title: 'Download invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) => r.run.state === 'complete' && r.run.creditsUsed > 0 && r.steps.some((s) => s.verb === 'Done'),
  },
  // Runs after "default" in the same browser session: the second run of the
  // same automation replays the remembered path (tier 1) with zero model
  // calls. Paths are keyed by automation id, so the rename in between must
  // not lose it.
  replay: {
    command: { kind: 'start', task: { id: 'e2e-download-invoices', title: 'Download all invoices', site: `${HARNESS}/spike.html`, readOnly: false } },
    expect: (r) =>
      r.run.state === 'complete' &&
      r.run.creditsUsed === 0 &&
      r.steps.some((s) => s.tier === 1) &&
      r.steps.some((s) => /Replaying a remembered path/.test(s.verb)),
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

  await pushCommand(sc.command);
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
  const backend = spawn('npx', ['tsx', 'src/dev.ts'], { cwd: resolve('backend'), shell: true });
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
    const debited = 500 - balance.balance;
    pass = pass && !!done && done.run.state === 'complete' && debited === done.run.creditsUsed;
    console.log(`[e2e] hosted run: state=${done?.run.state}, creditsUsed=${done?.run.creditsUsed}, serverDebit=${debited}`);

    // 2. Out of credits → paused:credits → top up → resume → completes (§9.7).
    await fetch('http://localhost:8787/test/credits', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user_id: userId, amount: -(balance.balance - 1) }),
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

const wxt = spawn('npx', ['wxt'], {
  shell: true,
  env: { ...process.env, SPIKE_CDP_PORT: String(CDP_PORT) },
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

  // "all", one name, or a comma-separated list run in one browser session
  // (replay needs default before it; "all" includes the paid `real`).
  const names = SCENARIO === 'all' ? Object.keys(SCENARIOS) : SCENARIO.split(',').map((s) => s.trim()).filter(Boolean);
  for (const name of names) {
    if (name === 'hosted') {
      allPass = (await runHosted()) && allPass;
    } else if (name === 'general') {
      allPass = (await runGeneral()) && allPass;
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
setTimeout(() => process.exit(allPass ? 0 : 1), 1500);
