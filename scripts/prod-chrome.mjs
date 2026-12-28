// The production build (.output/chrome-mv3) in a real Chrome, for the scripts
// that need one: prod-check.mjs and store-shots.mjs. Chrome is started the way
// the WXT dev runner starts it (web-ext), on a fresh profile that is thrown
// away afterwards.
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import webExt from 'web-ext';

export const OUT = resolve('.output/chrome-mv3');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A copy of the build that may already use `hosts`: Chrome's own permission
// dialog can't be clicked by a script. Only the manifest differs.
export function grantedCopy(hosts) {
  const dir = mkdtempSync(join(tmpdir(), 'prod-build-'));
  cpSync(OUT, dir, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  manifest.host_permissions = hosts;
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  return dir;
}

// ------------------------------------------------------------------ Chrome ---

export function freePort() {
  return new Promise((ok, fail) => {
    const probe = createServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => ok(port));
    });
  });
}

export async function until(what, fn, ms = 60_000, every = 250) {
  const started = Date.now();
  for (;;) {
    const value = await fn().catch(() => undefined);
    if (value) return value;
    if (Date.now() - started > ms) throw new Error(`timed out waiting for ${what}`);
    await sleep(every);
  }
}

export async function launch(sourceDir = OUT) {
  if (!existsSync(`${sourceDir}/manifest.json`)) throw new Error(`no production build in ${sourceDir}: run npm run build first`);
  const port = await freePort();
  const cdp = `http://127.0.0.1:${port}`;
  const runner = await webExt.cmd.run({
    target: 'chromium',
    sourceDir,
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
  console.log(`[prod] extension ${id} loaded from ${sourceDir}`);
  return { cdp, id, sw, exit: () => runner.exit() };
}

// A CDP session on one target, with the exceptions it threw.
export class Session {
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
export async function openPage(browser, path) {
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

export async function dbReady(page) {
  await until('the database', () => page.eval(async () => (await indexedDB.databases()).some((d) => d.name === 'browser-agent' && d.version > 1)));
}

export async function dbPut(page, rows) {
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
