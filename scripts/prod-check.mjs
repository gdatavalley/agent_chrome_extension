// Checks on the PRODUCTION build (.output/chrome-mv3) in real Chrome. The E2E
// harness drives the dev build through dev-only hooks that a production build
// doesn't contain, so these checks go through the extension's own pages and
// its database instead, as a user's browser would. Build first:
//
//   WXT_WORKER_URL=https://<server> npm run build
//   node scripts/prod-check.mjs provider-name,copy,keys   (no argument: all)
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
  // The own-key page: on credits it has no add form at all.
  await dbPut(settings, { settings: [{ key: 'llm.mode', value: 'byok' }] });
  await settings.send('Page.reload');
  const keys = await until('Settings › Keys', () => settings.eval(() => {
    const select = document.querySelector('select[aria-label="Billing mode"]');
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
  await dbDelete(settings, 'settings', ['llm.mode']);
  for (const page of [settings, guard, onboarding]) page.close();
}

async function dbDelete(page, table, keys) {
  await dbReady(page);
  return page.eval(async (table, keys) => {
    const db = await new Promise((ok, fail) => {
      const req = indexedDB.open('browser-agent');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    await new Promise((ok, fail) => {
      const tx = db.transaction(table, 'readwrite');
      for (const key of keys) tx.objectStore(table).delete(key);
      tx.oncomplete = ok;
      tx.onerror = () => fail(tx.error);
    });
    db.close();
    return true;
  }, table, keys);
}

async function dbGet(page, table, key) {
  return page.eval(async (table, key) => {
    const db = await new Promise((ok, fail) => {
      const req = indexedDB.open('browser-agent');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    });
    const value = await new Promise((ok, fail) => {
      const req = db.transaction(table).objectStore(table).get(key);
      req.onsuccess = () => ok(req.result ?? null);
      req.onerror = () => fail(req.error);
    });
    db.close();
    return value;
  }, table, key);
}

// Opens a page, reads it until `read` returns something, then closes it.
async function readPage(browser, path, read, what, thrown, ...args) {
  const tab = await openPage(browser, path);
  try {
    return await until(what, () => tab.eval(read, ...args), 20_000);
  } finally {
    thrown.push(...tab.exceptions);
    await fetch(`${browser.cdp}/json/close/${tab.targetId}`).catch(() => {});
    tab.close();
  }
}

// Work package D, step 1: on credits, Settings › Keys names no provider and
// offers no key test; on an own key, the user sees whose keys they are and
// chooses which one is used; Models prices the chosen model or says it can't;
// and the side panel says what each key problem needs, without offering credits.
// The keys are made up and never tested, so nothing is called.
async function keys(browser) {
  const thrown = [];
  const page = await openPage(browser, 'tasks.html');
  await setLanguage(page, 'en');
  const now = Date.now();
  const key = (id, label, createdAt) => ({ id, provider: 'openai', label, ciphertext: [1, 2, 3], iv: [1], createdAt, lastVerifiedAt: createdAt });
  await dbPut(page, { keys: [key('prod-key-a', 'sk-··········aaaa', now - 2000), key('prod-key-b', 'sk-··········bbbb', now - 1000)] });

  // Credits, the default of a fresh install.
  const credits = await readPage(browser, 'options.html#keys', () => {
    const text = document.body.innerText;
    return text.includes('saved keys') ? { text, buttons: [...document.querySelectorAll('button')].map((b) => b.textContent) } : undefined;
  }, 'Settings › Keys on credits', thrown);
  check('on credits, Keys names no provider and shows no key', !/openai|gpt-|sk-/i.test(credits.text), credits.text.match(/openai|gpt-|sk-/i)?.[0] ?? 'nothing named');
  check('on credits, Keys has no Test button', !credits.buttons.some((b) => /test/i.test(b)), credits.buttons.join(' / '));
  check('on credits, Keys says the saved keys are not used', credits.text.includes('2 saved keys aren’t used while you’re on credits.'));

  // Own key, with the older key chosen.
  await dbPut(page, { settings: [{ key: 'llm.mode', value: 'byok' }, { key: 'llm.keyId', value: 'prod-key-a' }] });
  const settings = await openPage(browser, 'options.html#keys');
  const own = await until('Settings › Keys on an own key', () => settings.eval(() => {
    const rows = [...document.querySelectorAll('.setting-row')].filter((r) => r.textContent.includes('sk-'));
    const input = document.querySelector('input[type=password]');
    const provider = input?.parentElement.querySelector('select');
    return rows.length === 2 && provider ? {
      rows: rows.map((r) => r.innerText.replace(/\s+/g, ' ')),
      providers: [...provider.options].map((o) => o.textContent),
      autocomplete: input.getAttribute('autocomplete'),
      placeholder: input.placeholder,
    } : undefined;
  }), 20_000);
  check('own key: each saved key says whose it is', own.rows.every((r) => r.startsWith('OpenAI')), own.rows.join(' | '));
  check('own key: the chosen key is in use, the other can be chosen',
    /aaaa.*in use/.test(own.rows.join('|')) && /bbbb.*Use this key/.test(own.rows.join('|')), own.rows.join(' | '));
  check('own key: the add form offers the providers of the table, with a key field the browser won’t fill',
    own.providers.join() === 'OpenAI' && own.autocomplete === 'off' && own.placeholder === 'sk-…', `${own.providers.join(' / ')}, autocomplete=${own.autocomplete}`);
  await settings.eval(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use this key')?.click());
  const chosen = await until('the choice to be saved', async () => (await dbGet(settings, 'settings', 'llm.keyId'))?.value === 'prod-key-b' || undefined, 10_000).catch(() => false);
  const moved = await until('the page to follow', () => settings.eval(() => /bbbb.*in use/.test(document.body.innerText.replace(/\s+/g, ' ')) || undefined), 10_000).catch(() => false);
  check('own key: "Use this key" switches the key in use', chosen === true && moved === true);
  thrown.push(...settings.exceptions);
  settings.close();

  // Models: prices follow the model, and an unknown one has none.
  const models = async (model) => {
    await dbPut(page, { settings: [{ key: 'model.openai', value: { model, reasoningEffort: 'low' } }] });
    return readPage(browser, 'options.html#models', (model) => {
      const input = document.querySelector('input[list]');
      return input?.value === model ? {
        text: document.body.innerText,
        suggestions: [...document.querySelectorAll('datalist option')].map((o) => o.value),
      } : undefined;
    }, `Models with ${model}`, thrown, model).catch(() => null);
  };
  const mini = await models('gpt-5.4-mini');
  check('Models shows the provider and the prices of the chosen model',
    !!mini && /Provider\s+OpenAI/.test(mini.text) && /\$0\.75/.test(mini.text) && /\$4\.50/.test(mini.text), mini ? mini.text.match(/Input[^\n]*\n?[^\n]*/)?.[0] : 'not shown');
  check('Models suggests models it can price', !!mini && mini.suggestions.length > 3 && mini.suggestions.includes('gpt-5.6-luna'), mini?.suggestions.join(' '));
  const unknown = await models('made-up-model');
  check('Models says when it doesn’t know a model’s prices', !!unknown && /Prices\s+not known/.test(unknown.text) && !/\$0\.00/.test(unknown.text));

  // The side panel: one text per key problem, none of them about credits.
  const expected = {
    missing: ['Add your API key', 'options.html#keys'],
    refused: ['Your provider refused your key', 'options.html#keys'],
    balance: ['Your provider account is out of funds', null],
    model: ['Your provider won’t run this model', 'options.html#models'],
  };
  const base = {
    kind: 'automation', taskId: 'prod-key-task', taskTitle: 'Key problem', state: 'paused:auth', origins: ['https://example.com'],
    readOnly: true, maxSteps: 50, stepCount: 1, creditsUsed: 0, tier: 2, scheduled: false, startedAt: now, billing: 'byok',
  };
  await dbPut(page, { runs: Object.keys(expected).map((p) => ({ ...base, id: `prod-key-${p}`, error: `key: ${p}` })) });
  for (const [problem, [title, link]] of Object.entries(expected)) {
    const panel = await openPage(browser, 'sidepanel.html');
    await panel.eval((id) => chrome.storage.session.set({ 'panel.currentRunId': id }), `prod-key-${problem}`);
    const seen = await until(`the panel for ${problem}`, () => panel.eval((title) => {
      const text = document.body.innerText;
      return text.includes(title) ? { text, links: [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '') } : undefined;
    }, title), 20_000).catch(() => null);
    const linked = link === null || !!seen?.links.some((h) => h.endsWith(link));
    check(`panel, key ${problem}: says what to do, offers no credits`,
      !!seen && linked && !/credit/i.test(seen.text) && !/openai/i.test(seen.text), seen ? seen.text.split('\n').slice(0, 3).join(' / ') : 'not shown');
    thrown.push(...panel.exceptions);
    await fetch(`${browser.cdp}/json/close/${panel.targetId}`).catch(() => {});
    panel.close();
  }

  check('these pages threw nothing', thrown.length === 0 && page.exceptions.length === 0, [...thrown, ...page.exceptions].join(' | '));
  await dbDelete(page, 'settings', ['llm.mode', 'llm.keyId', 'model.openai']);
  await dbDelete(page, 'keys', ['prod-key-a', 'prod-key-b']);
  await setLanguage(page, null);
  page.close();
}

const CHECKS = { 'provider-name': providerName, copy, keys };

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
