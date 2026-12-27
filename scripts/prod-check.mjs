// Checks on the PRODUCTION build (.output/chrome-mv3) in real Chrome. The E2E
// harness drives the dev build through dev-only hooks that a production build
// doesn't contain, so these checks go through the extension's own pages and
// its database instead, as a user's browser would. Build first:
//
//   WXT_WORKER_URL=https://<server> npm run build
//   node scripts/prod-check.mjs provider-name
//
// Chrome is started the way the WXT dev runner starts it (web-ext), on a fresh
// profile that is thrown away afterwards. Nothing here calls a model, so these
// checks spend nothing.
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import webExt from 'web-ext';

const OUT = resolve('.output/chrome-mv3');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ Chrome ---

function freePort() {
  return new Promise((ok, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => ok(port));
    });
  });
}

async function until(what, fn, ms = 60_000, every = 250) {
  const started = Date.now();
  for (;;) {
    const value = await fn().catch(() => undefined);
    if (value) return value;
    if (Date.now() - started > ms) throw new Error(`timed out waiting for ${what}`);
    await sleep(every);
  }
}

async function launch() {
  if (!existsSync(`${OUT}/manifest.json`)) throw new Error(`no production build in ${OUT}: run npm run build first`);
  const port = await freePort();
  const cdp = `http://127.0.0.1:${port}`;
  const runner = await webExt.cmd.run({
    target: 'chromium',
    sourceDir: OUT,
    args: ['--unsafely-disable-devtools-self-xss-warnings', `--remote-debugging-port=${port}`, '--lang=en-US'],
    noReload: true,
    noReloadManagerExtension: true,
    noInput: true,
  }, { shouldExitProgram: false });
  await until('Chrome', () => fetch(`${cdp}/json/version`).then((r) => r.ok), 150_000, 500);
  const sw = await until('the extension', async () => {
    const targets = await fetch(`${cdp}/json/list`).then((r) => r.json());
    return targets.find((t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://'));
  }, 60_000, 500);
  const id = new URL(sw.url).host;
  console.log(`[prod] extension ${id} loaded from ${OUT}`);
  return { cdp, id, sw, exit: () => runner.exit() };
}

// A CDP session on one target, with the exceptions it threw.
class Session {
  constructor(ws) {
    this.ws = ws;
    this.next = 1;
    this.waiting = new Map();
    this.exceptions = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.waiting.has(msg.id)) {
        const { ok, fail } = this.waiting.get(msg.id);
        this.waiting.delete(msg.id);
        if (msg.error) fail(new Error(`${msg.error.message} ${msg.error.data ?? ''}`));
        else ok(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        const what = d.exception?.description ?? d.exception?.value ?? d.exception?.className ?? '';
        const where = d.stackTrace?.callFrames?.[0] ?? { url: d.url, lineNumber: d.lineNumber };
        // Only the extension's own code counts. Code this script evaluates has
        // no URL, and a reload while it waits rejects it with nothing.
        if (!where.url?.startsWith('chrome-extension://')) return;
        this.exceptions.push(`${d.text} ${what} at ${where.url?.split('/').pop()}:${where.lineNumber}`.trim());
        if (process.env.PROD_CHECK_DEBUG) console.log('[prod] exception', JSON.stringify(d).slice(0, 1500));
      }
    };
  }

  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
    const s = new Session(ws);
    await s.send('Runtime.enable');
    await s.send('Page.enable').catch(() => {});
    return s;
  }

  send(method, params = {}) {
    const id = this.next++;
    return new Promise((ok, fail) => {
      this.waiting.set(id, { ok, fail });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  // Runs fn (a function, or source text) in the page with args, and returns
  // its JSON value.
  async eval(fn, ...args) {
    const expression = typeof fn === 'function' ? `(${fn})(...${JSON.stringify(args)})` : fn;
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  close() { this.ws.close(); }
}

// Opens a new tab on an extension page. /json/new would cut a #route off as
// its own fragment, so the tab opens blank and then goes to the address.
async function openPage(browser, path) {
  const res = await fetch(`${browser.cdp}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const page = await Session.open(target.webSocketDebuggerUrl);
  page.targetId = target.id;
  await page.send('Page.navigate', { url: `chrome-extension://${browser.id}/${path}` });
  await until(`${path} to load`, () => page.eval(() => location.protocol === 'chrome-extension:' && document.readyState === 'complete'));
  return page;
}

// ---------------------------------------------------------------- database ---
// The extension's Dexie database, through plain IndexedDB. A page opens it
// first; opening it here before that would create an empty version 1.

async function dbReady(page) {
  await until('the database', () => page.eval(async () => (await indexedDB.databases()).some((d) => d.name === 'browser-agent' && d.version > 1)));
}

async function dbPut(page, rows) {
  await dbReady(page);
  return page.eval(async (rows) => {
    const db = await new Promise((ok, fail) => {
      const req = indexedDB.open('browser-agent');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    await new Promise((ok, fail) => {
      const tx = db.transaction(Object.keys(rows), 'readwrite');
      for (const [table, list] of Object.entries(rows)) for (const row of list) tx.objectStore(table).put(row);
      tx.oncomplete = ok;
      tx.onerror = () => fail(tx.error);
    });
    db.close();
    return true;
  }, rows);
}

const setLanguage = (page, lang) => dbPut(page, { settings: [{ key: 'ui.language', value: lang }] });

// ------------------------------------------------------------------ checks ---

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

// Work package C: a credits run's details name no model, own-key runs do, and
// onboarding says what our providers may keep, in every language.
async function providerName(browser) {
  const page = await openPage(browser, 'tasks.html');
  const now = Date.now();
  const task = {
    id: 'prod-check-task', title: 'Check the run details', site: 'https://example.com', readOnly: true,
    maxSteps: 50, allowNewTabs: false, allowOffOrigin: false, allowIframes: false, schedule: null, createdAt: now - 60_000,
  };
  const base = {
    kind: 'automation', taskId: task.id, taskTitle: task.title, state: 'complete', origins: [task.site], readOnly: true,
    maxSteps: 50, stepCount: 3, tier: 2, scheduled: false,
  };
  // Each run has its own file name, so a read can tell which run is on screen.
  const runs = [
    { ...base, id: 'prod-hosted', startedAt: now - 50_000, endedAt: now - 49_000, creditsUsed: 8.3, billing: 'hosted', model: 'gpt-5.6-luna', effort: 'low', tokens: 6000 },
    { ...base, id: 'prod-legacy', startedAt: now - 40_000, endedAt: now - 39_000, creditsUsed: 4, model: 'gpt-5.6-luna', effort: 'low' },
    { ...base, id: 'prod-byok', startedAt: now - 30_000, endedAt: now - 29_000, creditsUsed: 0, billing: 'byok', model: 'gpt-5-mini', effort: 'low', tokens: 5000, costUsd: 0.002 },
  ].map((r) => ({ ...r, files: [`${r.id}.pdf`] }));
  await dbPut(page, { tasks: [task], runs });

  // A fresh tab per read: a page that just changed language re-renders, and a
  // reused tab could still show the run before.
  const exceptions = [];
  const modelRow = async (runId) => {
    const tab = await openPage(browser, `tasks.html#automation/${task.id}/run/${runId}`);
    try {
      return await until(`run ${runId}`, () => tab.eval((file) => {
        const heading = document.getElementById('h-run');
        const dl = heading?.parentElement.querySelector('dl');
        if (!dl?.textContent.includes(file)) return undefined;
        const rows = [...dl.querySelectorAll('dt')];
        const dt = rows[rows.length - 2]; // "Model and billing", just before "Guardrails then"
        return dt ? { term: dt.textContent, value: dt.nextElementSibling.textContent, body: document.body.innerText } : undefined;
      }, `${runId}.pdf`), 20_000);
    } finally {
      exceptions.push(...tab.exceptions);
      await fetch(`${browser.cdp}/json/close/${tab.targetId}`).catch(() => {});
      tab.close();
    }
  };

  for (const lang of ['en', 'it', 'de']) {
    await setLanguage(page, lang);
    for (const id of ['prod-hosted', 'prod-legacy']) {
      const row = await modelRow(id);
      const named = /gpt-|luna|openai/i.test(row.body);
      check(`${lang}: credits run ${id === 'prod-legacy' ? 'recorded before billing was stored ' : ''}shows no model`,
        !named && !/gpt/i.test(row.value), `${row.term}: ${row.value}`);
    }
    const own = await modelRow('prod-byok');
    check(`${lang}: own-key run still names its model`, own.value.startsWith('gpt-5-mini'), `${own.term}: ${own.value}`);
  }
  check('run details pages threw nothing', exceptions.length === 0, exceptions.join(' | '));

  const expected = { en: '30 days', it: '30 giorni', fr: '30 jours', es: '30 días', de: '30 Tage', pt: '30 dias' };
  const thrown = [];
  for (const [lang, words] of Object.entries(expected)) {
    await setLanguage(page, lang);
    const onboarding = await openPage(browser, 'onboarding.html');
    try {
      await until('onboarding step 1', () => onboarding.eval(() => {
        const start = document.querySelector('.btn--solid');
        if (!start) return false;
        start.click();
        return true;
      }), 20_000);
      const text = await until('onboarding step 2', () => onboarding.eval(() => document.querySelector('.lead')?.parentElement?.querySelector('.prose')?.textContent), 20_000);
      check(`${lang}: onboarding says our providers may keep it for ${words}`, text.includes(words) && !/openai|gpt-/i.test(text), text.slice(-90));
    } finally {
      thrown.push(...onboarding.exceptions);
      await fetch(`${browser.cdp}/json/close/${onboarding.targetId}`).catch(() => {});
      onboarding.close();
    }
  }
  check('onboarding threw nothing', thrown.length === 0, thrown.join(' | '));
  await setLanguage(page, null); // back to following Chrome, for the next check
  check('the page used for the database threw nothing', page.exceptions.length === 0, page.exceptions.join(' | '));
  page.close();
}

// What a user reads on the own-key screens: no notes about unfinished work,
// no code words, and only providers whose keys work are offered.
const DEV_WORDS = /wired up|not wired|Web Crypto|\bLLM\b|one-token|re-observ|escalation|off-origin|\bmock\b|\(dev/i;

async function copy(browser) {
  const settings = await openPage(browser, 'options.html#keys');
  await setLanguage(settings, 'en');
  await settings.send('Page.reload');
  const keys = await until('Settings › Keys', () => settings.eval(() => {
    const select = document.querySelector('select');
    const text = document.querySelector('main')?.innerText ?? document.body.innerText;
    return select && text.includes('Before it’s saved')
      ? { text, modes: [...select.options].map((o) => o.textContent) }
      : undefined;
  }), 20_000);
  check('Settings › Keys reads as product text', !DEV_WORDS.test(keys.text) && !/gemini/i.test(keys.text), keys.text.match(DEV_WORDS)?.[0] ?? 'no developer words');
  check('Settings › Keys offers no mock mode', keys.modes.every((m) => !/mock/i.test(m)), keys.modes.join(' / '));

  const guard = await openPage(browser, 'options.html#guardrails');
  const guardText = await until('Settings › Guardrails', () => guard.eval(() => {
    const text = document.body.innerText;
    return text.includes('Other sites') ? text : undefined;
  }), 20_000);
  check('Settings › Guardrails has no code words', !/off-origin/i.test(guardText), guardText.match(/off-origin/i)?.[0] ?? 'Other sites');

  const onboarding = await openPage(browser, 'onboarding.html');
  await until('onboarding step 1', () => onboarding.eval(() => {
    const start = document.querySelector('.btn--solid');
    start?.click();
    return Boolean(start);
  }), 20_000);
  await until('the own-key link', () => onboarding.eval(() => {
    const own = document.querySelector('p.prose b');
    own?.click();
    return Boolean(own);
  }), 20_000);
  const step = await until('the key step', () => onboarding.eval(() => {
    const select = document.querySelector('select[aria-label]');
    const input = document.querySelector('input[type=password]');
    return select && input
      ? { providers: [...select.options].map((o) => o.textContent), text: document.body.innerText }
      : undefined;
  }), 20_000);
  check('onboarding offers only providers that work', step.providers.join() === 'OpenAI', step.providers.join(' / '));
  check('onboarding key step reads as product text', !DEV_WORDS.test(step.text), step.text.match(DEV_WORDS)?.[0] ?? 'no developer words');

  const thrown = [...settings.exceptions, ...guard.exceptions, ...onboarding.exceptions];
  check('these pages threw nothing', thrown.length === 0, thrown.join(' | '));
  for (const page of [settings, guard, onboarding]) page.close();
}

const CHECKS = { 'provider-name': providerName, copy };

// -------------------------------------------------------------------- main ---

const names = (process.argv[2] ?? Object.keys(CHECKS).join(',')).split(',');
for (const name of names) if (!CHECKS[name]) throw new Error(`unknown check ${name}; known: ${Object.keys(CHECKS).join(', ')}`);

const browser = await launch();
let failed = false;
try {
  for (const name of names) {
    console.log(`\n[prod] ${name}`);
    await CHECKS[name](browser);
  }
} catch (err) {
  failed = true;
  console.error('[prod] check aborted:', err.message);
} finally {
  await browser.exit().catch(() => {});
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} of ${results.length} passed`);
process.exit(failed || bad.length > 0 ? 1 : 0);
