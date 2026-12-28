// The Chrome Web Store screenshots, from the PRODUCTION build in a real
// Chrome: 1280×800, five for each language of the listing, saved in
// docs/store/screenshots/<language>/. Run it again whenever the name, the icon
// or a screen changes. Build first:
//
//   WXT_WORKER_URL=https://<server> npm run build
//   node scripts/store-shots.mjs            all six languages
//   node scripts/store-shots.mjs en,de      only these
//
// The screens are the extension's own, filled with made-up data
// (store-shots.data.mjs) straight into its database: no account, no model and
// no website is used. In 2 and 3 the website and the side panel are pictured
// one by one and put side by side, as Chrome shows them: a script can't
// picture Chrome's own window.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dbPut, grantedCopy, launch, openPage, sleep, until } from './prod-chrome.mjs';
import { LANGS, TEXTS } from './store-shots.data.mjs';
import { profilesNow, removeNewProfiles } from './temp-profiles.mjs';

const TO = resolve('docs/store/screenshots');
const [WIDTH, HEIGHT, PANEL] = [1280, 800, 360];
const PORTAL = 'https://suppliers.example.com';
const EXPENSES = 'https://expenses.example.com';
const HOMES = 'https://homes.example.com';
const DAY = 86_400_000;

const langs = (process.argv[2] ?? Object.keys(LANGS).join(',')).split(',');
for (const lang of langs) if (!LANGS[lang]) throw new Error(`unknown language ${lang}; known: ${Object.keys(LANGS).join(', ')}`);

// This morning at 9:12, or yesterday's when it is still earlier than that.
const morning = new Date();
morning.setHours(9, 12, 4, 0);
if (morning.getTime() > Date.now() - 600_000) morning.setDate(morning.getDate() - 1);
const T0 = morning.getTime();

function rowsFor(lang) {
  const text = TEXTS[lang];
  const found = (n) => ({ key: 'log.found', params: { n }, count: n });
  const task = (id, title, site, extra = {}) => ({
    id, title, site, readOnly: true, maxSteps: 50, allowNewTabs: false, allowOffOrigin: false, allowIframes: false,
    schedule: null, createdAt: T0 - 20 * DAY, ...extra,
  });
  const run = (id, taskId, title, site, extra = {}) => ({
    id, kind: 'automation', taskId, taskTitle: title, state: 'complete', origins: [site], sitesVisited: [site], readOnly: true,
    maxSteps: 50, stepCount: 6, tier: 2, scheduled: true, creditsUsed: 4.2, billing: 'hosted', claimed: 'hosted',
    startedAt: T0 - DAY, endedAt: T0 - DAY + 41_000, lang, ...extra,
  });
  const step = (runId, n, at, verb, extra = {}) => ({ runId, n, ts: T0 + at * 1000, tier: 2, kind: 'action', verb, ...extra });
  const invoice = (n) => `INV-20${41 + n}`;
  const price = (value) => value.toLocaleString(LANGS[lang].locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const collected = (id, at) => ({ key: text.flats[id], values: {
    c1: text.flats[id], c2: price([780, 640, 850, 895, 820, 590, 875, 730][id]), c3: String([2, 1, 2, 2, 2, 1, 2, 2][id]),
    c4: new Date(at - (id % 3) * DAY).toISOString().slice(0, 10), c5: `${HOMES}/flats/${4817 - id * 13}`,
  }, collectedAt: at });
  const columns = text.cols.map((name, i) => ({ id: `c${i + 1}`, name, kind: ['text', 'text', 'number', 'date', 'link'][i] }));
  const recipe = {
    itemSelector: 'li.flat', keyField: 'c1', pageUrl: `${HOMES}/flats`, golden: { count: 24, fill: {} },
    fields: columns.map((c) => ({ ...c, path: `.${c.id}`, attr: c.kind === 'link' ? 'href' : 'text' })),
  };
  return {
    settings: [
      { key: 'ui.language', value: lang }, { key: 'ui.theme', value: 'light' }, { key: 'llm.mode', value: 'hosted' },
      { key: 'entitlement.signedIn', value: true }, { key: 'entitlement.plan', value: 'credits' },
      { key: 'entitlement.creditsRemaining', value: 2612 },
    ],
    tasks: [
      task('shot-invoices', text.invoicesTask, PORTAL, { schedule: { days: [1], time: '09:00' }, lastRunAt: T0 }),
      task('shot-flats', text.flatsTask, HOMES, {
        createdAt: T0 - 12 * DAY, schedule: { days: [0, 1, 2, 3, 4, 5, 6], time: '08:00' }, lastRunAt: T0 - 4_200_000,
        collect: { enabled: true, datasetId: 'shot-table', recipe, confirmedAt: T0 - 12 * DAY, maxNewPerRun: 50 },
      }),
      task('shot-expenses', text.expensesTask, EXPENSES, { readOnly: false, createdAt: T0 - 6 * DAY, lastRunAt: T0 + 60_000 }),
    ],
    runs: [
      run('shot-invoices-old', 'shot-invoices', text.invoicesTask, PORTAL, { startedAt: T0 - 7 * DAY, endedAt: T0 - 7 * DAY + 52_000 }),
      run('shot-invoices-now', 'shot-invoices', text.invoicesTask, PORTAL, {
        state: 'running', stepCount: 5, creditsUsed: 3.1, scheduled: false, startedAt: T0, endedAt: undefined,
      }),
      ...[3, 2, 1, 0].map((d) => run(`shot-flats-${d}`, 'shot-flats', text.flatsTask, HOMES, {
        startedAt: T0 - 4_200_000 - d * DAY, endedAt: T0 - 4_200_000 - d * DAY + 8_000, stepCount: 1, creditsUsed: 1,
      })),
      run('shot-expenses-now', 'shot-expenses', text.expensesTask, EXPENSES, {
        state: 'paused:gate', stepCount: 6, creditsUsed: 4.4, readOnly: false, scheduled: false, startedAt: T0 + 60_000, endedAt: undefined,
      }),
      ...[[text.ask1, PORTAL, 4, 3_600_000], [text.ask2, PORTAL, 7, DAY]].map(([title, site, stepCount, ago], i) =>
        run(`shot-ask-${i}`, '', title, site, {
          kind: 'general', stepCount, maxSteps: 0, scheduled: false, readOnly: false, tokens: 14_000,
          startedAt: T0 - ago, endedAt: T0 - ago + 40_000, lastActivityAt: T0 - ago + 40_000,
        })),
    ],
    steps: [
      step('shot-invoices-now', 0, 0, 'Found 64 things to interact with', {
        kind: 'info', verbMsg: found(64), noteMsg: { key: 'log.startReadOnlyNoTabs', params: { host: 'suppliers.example.com', max: 50 } }, note: 'suppliers.example.com',
      }),
      step('shot-invoices-now', 1, 4, 'Clicked', { target: text.nav[2], ref: '⟨link #7⟩' }),
      ...[0, 1, 2, 3].map((i) => step('shot-invoices-now', i + 2, 9 + i * 5, 'Clicked', { target: `${text.download} ${invoice(4 - i)}`, ref: `⟨button #${21 + i * 3}⟩` })),
      step('shot-expenses-now', 0, 60, 'Found 38 things to interact with', {
        kind: 'info', verbMsg: found(38), noteMsg: { key: 'log.startCanWriteNoTabs', params: { host: 'expenses.example.com', max: 50 } }, note: 'expenses.example.com',
      }),
      ...[0, 1, 2, 3].map((i) => step('shot-expenses-now', i + 1, 64 + i * 6, 'Typed', { target: text.lines[i], ref: `⟨textbox #${12 + i * 2}⟩` })),
      step('shot-expenses-now', 5, 90, 'Clicked', { target: text.draft, ref: '⟨button #24⟩' }),
      step('shot-expenses-now', 6, 96, 'Needs your approval', {
        kind: 'gate', ref: `⟨button #25⟩ ${text.submit}`, note: text.submit, noteMsg: { key: 'gate.detail.send', params: { name: text.submit } },
      }),
    ],
    gates: [{
      id: 'shot-gate', runId: 'shot-expenses-now', stepN: 6, kind: 'send', irreversible: true, status: 'pending', createdAt: T0 + 96_000,
      detail: text.submit, detailMsg: { key: 'gate.detail.send', params: { name: text.submit } }, ref: `⟨button #25⟩ ${text.submit}`,
      approveLabel: 'Send it', approveMsg: { key: 'gate.approve.send' }, stopLabel: 'Stop here',
    }],
    datasets: [{
      id: 'shot-table', taskId: 'shot-flats', runId: 'shot-flats-3', title: text.flatsTask, columns, keyField: 'c1', rowCount: 8,
      createdAt: T0 - 12 * DAY, updatedAt: T0 - 4_200_000, recipe,
    }],
    rows: text.flats.map((_, i) => ({ datasetId: 'shot-table', runId: i < 3 ? 'shot-flats-0' : `shot-flats-${1 + (i % 3)}`, ...collected(i, T0 - 4_192_000 - (i < 3 ? 0 : 1 + (i % 3)) * DAY) })),
    meter: [{ id: 'local', ewmaCredits: 4, completedRuns: 14, byokTokens: 0, byokCostUsd: 0, monthBucket: new Date().toISOString().slice(0, 7) }],
  };
}

// The two made-up websites, drawn from the texts.
function website(lang, which) {
  const text = TEXTS[lang];
  const { locale } = LANGS[lang];
  const date = (ago) => new Date(T0 - ago * DAY).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' });
  const money = (n) => n.toLocaleString(locale, { style: 'currency', currency: 'EUR' });
  const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const table = (cols, rows) => `<table><thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const page = which === 'portal'
    ? { name: text.portal, nav: text.nav, on: 2, title: text.invoices, body: table([...text.invoiceCols, ''], [412.5, 1280, 96.4, 733.1, 218, 1540.75, 87.2, 364].map((n, i) => [
      `INV-20${45 - i}`, date(1 + i * 4), money(n), `<span class="tag${i > 5 ? '' : ' ok'}">${esc(i > 5 ? text.due : text.paid)}</span>`, `<span class="btn">${esc(text.download)}</span>`,
    ])) }
    : { name: text.expenses, nav: [text.report], on: 0, title: text.report, body: `${table(text.expenseCols, [118.4, 246, 73.9, 18.5].map((n, i) => [
      esc(text.lines[i]), date(12 - i), `<span class="field">${money(n)}</span>`,
    ]))}<p class="sum"><span>${esc(text.total)}</span><b>${money(456.8)}</b></p><p class="end"><span class="btn">${esc(text.draft)}</span><span class="btn main">${esc(text.submit)}</span></p>` };
  return `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;font:15px/1.5 "Segoe UI",system-ui,sans-serif;color:#26302c;background:#f4f5f1}
    header{display:flex;align-items:center;gap:32px;padding:0 40px;height:64px;background:#24443a;color:#fff}
    header b{font-size:17px} nav{display:flex;gap:24px} nav span{opacity:.75;line-height:64px} nav .on{opacity:1;box-shadow:inset 0 -3px #d9b76a}
    main{margin:36px 40px;background:#fff;border:1px solid #dfe2da;border-radius:8px;padding:28px 32px}
    h1{font-size:24px;font-weight:600;margin:0 0 18px} table{width:100%;border-collapse:collapse}
    th{text-align:left;font-weight:500;color:#6b756f;font-size:13px;padding:8px 10px;border-bottom:1px solid #dfe2da}
    td{padding:12px 10px;border-bottom:1px solid #eceee8} .btn{display:inline-block;border:1px solid #b9c2bb;border-radius:5px;padding:4px 14px;white-space:nowrap}
    .btn.main{background:#24443a;border-color:#24443a;color:#fff;outline:3px solid #d9b76a;outline-offset:2px}
    .tag{font-size:13px;color:#8a5a12;background:#f8eed6;border-radius:4px;padding:2px 9px;white-space:nowrap} .tag.ok{color:#24573f;background:#e2efe6}
    .field{display:inline-block;border:1px solid #cdd3cc;border-radius:5px;padding:5px 12px;min-width:110px}
    .sum{display:flex;justify-content:space-between;padding:6px 10px;font-size:17px} .end{display:flex;gap:14px;justify-content:flex-end;margin:26px 0 4px}
  </style><header><b>${esc(page.name)}</b><nav>${page.nav.map((n, i) => `<span class="${i === page.on ? 'on' : ''}">${esc(n)}</span>`).join('')}</nav></header>
  <main><h1>${esc(page.title)}</h1>${page.body}</main>`;
}

// Chrome draws only the tab in front, so a tab comes forward before it is used.
const size = async (page, width) => {
  await page.send('Page.bringToFront');
  await page.send('Emulation.setScrollbarsHidden', { hidden: true });
  await page.send('Emulation.setDeviceMetricsOverride', { width, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
};
const picture = async (page) => (await page.send('Page.captureScreenshot', { format: 'png' })).data;
const settled = (page) => page.eval(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
});

// Six languages take about half a minute; never hang on a page that won't draw.
setTimeout(() => { console.error('[shots] gave up after three minutes'); process.exit(1); }, 180_000).unref();

const before = profilesNow();
const build = grantedCopy([PORTAL, EXPENSES, HOMES].map((site) => `${site}/*`));
const browser = await launch(build);
const problems = [];
try {
  const tab = await openPage(browser, 'tasks.html');
  const canvas = await openPage(browser, 'tasks.html');
  await size(canvas, WIDTH);

  // An extension page, once `ready` (a text only the finished page has) shows.
  const extensionPage = async (path, width, ready) => {
    await size(tab, width);
    await tab.send('Page.navigate', { url: 'about:blank' });
    await tab.send('Page.navigate', { url: `chrome-extension://${browser.id}/${path}` });
    await until(`${path}: ${ready}`, () => tab.eval((ready) => document.body?.innerText.includes(ready), ready), 20_000);
    await settled(tab);
    await sleep(500); // a new row fades in
    return picture(tab);
  };
  // Drawn in a sandboxed page of its own: nothing here is loaded from the web.
  const draw = async (html, width) => {
    await size(canvas, width);
    await canvas.send('Page.navigate', { url: 'about:blank' });
    const { frameTree } = await canvas.send('Page.getFrameTree');
    await canvas.send('Page.setDocumentContent', { frameId: frameTree.frame.id, html });
    await settled(canvas);
    return picture(canvas);
  };
  const beside = async (site, panel) => draw(`<!doctype html><style>body{margin:0;display:flex}img{display:block}img+img{box-shadow:-1px 0 #d5dae3}</style>
    <img src="data:image/png;base64,${site}"><img src="data:image/png;base64,${panel}">`, WIDTH);

  for (const lang of langs) {
    const text = TEXTS[lang];
    const rows = rowsFor(lang);
    // Steps and rows get their numbers from the database: clear the last language's.
    await tab.eval(async () => {
      const db = await new Promise((ok, fail) => { const r = indexedDB.open('browser-agent'); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
      const tables = ['tasks', 'runs', 'steps', 'gates', 'datasets', 'rows'];
      await new Promise((ok, fail) => { const tx = db.transaction(tables, 'readwrite'); for (const t of tables) tx.objectStore(t).clear(); tx.oncomplete = ok; tx.onerror = () => fail(tx.error); });
      db.close();
    }).catch(() => {});
    await dbPut(tab, rows);
    const watch = (runId) => tab.eval((runId) => chrome.storage.session.set({ 'panel.currentRunId': runId }), runId);
    const dir = join(TO, LANGS[lang].store);
    mkdirSync(dir, { recursive: true });
    const save = (name, data) => writeFileSync(join(dir, `${name}.png`), Buffer.from(data, 'base64'));

    save('1-automations', await extensionPage('tasks.html', WIDTH, text.flatsTask));
    await watch('shot-invoices-now');
    save('2-every-step', await beside(await draw(website(lang, 'portal'), WIDTH - PANEL), await extensionPage('sidepanel.html', PANEL, text.invoicesTask)));
    await watch('shot-expenses-now');
    save('3-your-approval', await beside(await draw(website(lang, 'expenses'), WIDTH - PANEL), await extensionPage('sidepanel.html', PANEL, text.submit)));
    save('4-collected-data', await extensionPage('tasks.html#automation/shot-flats/data', WIDTH, text.flats[0]));
    save('5-limits', await extensionPage('options.html#guardrails', WIDTH, '50'));
    console.log(`[shots] ${lang}: 5 saved in docs/store/screenshots/${LANGS[lang].store}`);
  }
  problems.push(...tab.exceptions);
} finally {
  await browser.exit().catch(() => {});
  rmSync(build, { recursive: true, force: true });
  await removeNewProfiles(before);
}
if (problems.length) {
  console.error(`[shots] the pages reported problems:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
process.exit(0);
