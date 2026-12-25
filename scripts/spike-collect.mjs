// Collect data spike: does the page script find the right items on real
// pages, keep up with endless scrolling, and can images the page already
// loaded be read back for previews?
//
//   node scripts/spike-collect.mjs                 the local feed (/feed.html)
//   node scripts/spike-collect.mjs <url> [<url>…]  also these pages
//
// Runs a separate headless Chrome with a throwaway profile, and talks to it
// over CDP the way the extension does: an isolated world per page,
// Runtime.evaluate for the page script, mouse-wheel scrolling,
// Page.getResourceContent for images. Prints a report; changes nothing.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const SCRIPT = readFileSync(join(dir, '..', 'src', 'collect', 'page-script.js'), 'utf8');
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const HARNESS = 'http://localhost:8899';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- server ---
let server = null;
async function ensureServer() {
  if ((await fetch(`${HARNESS}/health`).catch(() => null))?.ok) return;
  server = spawn('node', [join(dir, 'serve.mjs')], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    if ((await fetch(`${HARNESS}/health`).catch(() => null))?.ok) return;
  }
  throw new Error('test server did not start');
}

// ------------------------------------------------------------------- CDP ---
class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.listeners = [];
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id != null && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(`${msg.error.message}`));
        else res(msg.result);
      } else if (msg.method) {
        for (const l of this.listeners) l(msg);
      }
    };
  }
  open() {
    return new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  once(method, timeoutMs = 30_000) {
    return new Promise((res) => {
      const t = setTimeout(() => res(null), timeoutMs);
      const l = (msg) => {
        if (msg.method !== method) return;
        clearTimeout(t);
        this.listeners = this.listeners.filter((x) => x !== l);
        res(msg.params);
      };
      this.listeners.push(l);
    });
  }
  close() { this.ws.close(); }
}

async function pageOp(cdp, contextId, op, arg) {
  const expression = `(${SCRIPT}\n)[${JSON.stringify(op)}](${JSON.stringify(arg ?? null)})`;
  const r = await cdp.send('Runtime.evaluate', { expression, contextId, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}

async function freshWorld(cdp) {
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', {
    frameId: frameTree.frame.id, worldName: 'browser-agent-collect', grantUniveralAccess: false,
  });
  return { frameId: frameTree.frame.id, contextId: executionContextId };
}

async function open(cdp, url) {
  const loaded = cdp.once('Page.loadEventFired', 45_000);
  await cdp.send('Page.navigate', { url });
  await loaded;
  await sleep(1500);
}

// Same rule as src/collect/recipe.ts pickKey: filled, unique, not a count.
const bestKey = (c) => c.fields
  .filter((f) => f.fill >= 0.9 && f.unique >= 0.95 && f.kind !== 'number')
  .sort((a, b) => (b.kind === 'link') - (a.kind === 'link') || b.unique - a.unique)[0]?.id;

const cut = (s, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// --------------------------------------------------------------- reports ---
async function report(cdp, url, { scrollRounds = 6 } = {}) {
  console.log(`\n=== ${url}`);
  await open(cdp, url);
  let { frameId, contextId } = await freshWorld(cdp);

  const t0 = Date.now();
  const det = await pageOp(cdp, contextId, 'detect', { max: 3 });
  console.log(`detect: ${Date.now() - t0} ms, ${det.candidates.length} lists`);
  det.candidates.forEach((c, i) => {
    console.log(`  list ${i + 1}: ${c.count} items  ${cut(c.itemSelector, 80)}`);
    for (const f of c.fields) {
      console.log(`    ${f.id.padEnd(3)} ${f.kind.padEnd(6)} ${String(Math.round(f.fill * 100)).padStart(3)}% filled ${String(Math.round(f.unique * 100)).padStart(3)}% unique  ${f.samples.map((s) => JSON.stringify(cut(s, 50))).join(' | ')}`);
    }
  });
  const top = det.candidates[0];
  if (!top) return { url, ok: false };

  // Collect with every field, scrolling like the agent does.
  const recipe = { itemSelector: top.itemSelector, fields: top.fields.map((f) => ({ id: f.id, path: f.path, attr: f.attr })) };
  const seen = new Map();
  const keyField = bestKey(top);
  for (let round = 0; round <= scrollRounds; round++) {
    const t1 = Date.now();
    const res = await pageOp(cdp, contextId, 'extract', recipe);
    let fresh = 0;
    for (const row of res.rows) {
      const key = keyField ? row[keyField] : JSON.stringify(row);
      if (!seen.has(key)) { seen.set(key, row); fresh++; }
      else for (const [k, v] of Object.entries(row)) if (v && !seen.get(key)[k]) seen.get(key)[k] = v;
    }
    console.log(`  round ${round}: ${res.rows.length} on page, ${fresh} new, ${seen.size} total, ${Date.now() - t1} ms${res.atBottom ? ', at bottom' : ''}`);
    if (round === scrollRounds) break;
    for (let i = 0; i < 3; i++) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 400, y: 400, deltaX: 0, deltaY: 480 });
      await sleep(150);
    }
    await sleep(900);
  }

  // Images: how many rows have one, and can the loaded bytes be read back?
  const imageFields = top.fields.filter((f) => f.kind === 'image' || f.kind === 'video');
  const rows = [...seen.values()];
  for (const f of imageFields) {
    const urls = rows.map((r) => r[f.id]).filter(Boolean);
    let read = 0;
    let bytes = 0;
    const tried = urls.slice(0, 8);
    const failures = new Set();
    for (const u of tried) {
      try {
        const r = await cdp.send('Page.getResourceContent', { frameId, url: u });
        const size = r.base64Encoded ? Math.floor((r.content.length * 3) / 4) : r.content.length;
        if (size > 0) { read++; bytes += size; }
      } catch (e) {
        failures.add(cut(e.message, 70));
      }
    }
    console.log(`  ${f.id} ${f.kind}: ${urls.length}/${rows.length} rows have one; read back ${read}/${tried.length}${read ? `, avg ${Math.round(bytes / read / 1024)} KB` : ''}${failures.size ? `; errors: ${[...failures].join(' / ')}` : ''}`);
  }
  return { url, ok: true, top, rows, recipe, contextId, frameId };
}

// --------------------------------------------------------------------- main ---
const extra = process.argv.slice(2);
await ensureServer();
const profile = mkdtempSync(join(tmpdir(), 'collect-spike-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', 'about:blank',
], { stdio: 'ignore' });

let cdp = null;
try {
  let targets = [];
  for (let i = 0; i < 60 && !targets.some((t) => t.type === 'page'); i++) {
    await sleep(250);
    targets = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).catch(() => []);
  }
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('Chrome did not start');
  cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send('Page.enable');

  // 1. The local feed, scrolled until it has loaded everything.
  const feed = await report(cdp, `${HARNESS}/feed.html`, { scrollRounds: 6 });

  // 2. The same recipe on the next "morning": 2 new posts above the old ones.
  if (feed.ok) {
    await open(cdp, `${HARNESS}/feed.html?new=2`);
    const { contextId } = await freshWorld(cdp);
    const res = await pageOp(cdp, contextId, 'extract', feed.recipe);
    const keyField = bestKey(feed.top);
    const known = new Set(feed.rows.map((r) => r[keyField]));
    const order = res.rows.map((r) => (known.has(r[keyField]) ? 'known' : 'NEW'));
    console.log(`\n=== ?new=2 with the saved recipe: ${res.rows.length} on page; first 6: ${order.slice(0, 6).join(', ')}`);
  }

  // 3. Any pages given on the command line.
  for (const url of extra) {
    try {
      await report(cdp, url, { scrollRounds: 2 });
    } catch (e) {
      console.log(`  failed: ${e.message}`);
    }
  }
} finally {
  cdp?.close();
  chrome.kill();
  server?.kill();
  await sleep(500);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Chrome may still hold files */ }
}
