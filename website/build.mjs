// Builds the public website: home, privacy, terms, refunds, support.
//
//   node website/build.mjs            writes website/dist (not in git)
//   node website/build.mjs --serve    the same, then shows it on localhost:8898
//   node website/build.mjs --publish  copies it into backend/hosting, which the
//                                     next `firebase deploy --only hosting`
//                                     puts online. Refuses while a detail is
//                                     blank or the texts aren't approved.
//
// The texts live once, in docs/store/*.md; prices come from the extension
// (src/shared/offers.ts). {{…}} is filled from website/details.json, and a
// blank one shows up marked in the preview.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => join(ROOT, ...p);
const DIST = at('website/dist');
const PUBLISH = process.argv.includes('--publish');
const read = (path) => readFileSync(at(path), 'utf8').replace(/\r\n/g, '\n');

const details = JSON.parse(read('website/details.json'));
const LABELS = {
  product: 'Product name', seller: 'Legal name', address: 'Address', country: 'country', vat: 'VAT number',
  phone: 'phone', support: 'support address', effective: 'date',
};

const blanks = new Set();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const BLANK = (key) => `\u0001${key}\u0002`; // marked after escaping
const fill = (text) => text.replace(/\{\{(\w+)\}\}/g, (_, key) => {
  if (!(key in LABELS)) throw new Error(`unknown detail {{${key}}}`);
  if (details[key]) return details[key];
  blanks.add(key);
  return BLANK(key);
});
const mark = (html) => html
  // Inside an address a mark would break the attribute: show plain text there.
  .replace(/(href|content|alt)="([^"]*)"/g, (_, a, v) => `${a}="${v.replace(/\u0001(\w+)\u0002/g, (__, k) => LABELS[k])}"`)
  .replace(/<title>[^<]*<\/title>/, (t) => t.replace(/\u0001(\w+)\u0002/g, (_, k) => LABELS[k]))
  .replace(/\u0001(\w+)\u0002/g, (_, k) => `<mark>${LABELS[k]}</mark>`);

// ---------------------------------------------------- Markdown, our subset ---
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function inline(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
      if (!/^(https:\/\/|mailto:|\/|#)/.test(url)) throw new Error(`link to ${url} isn't a public address`);
      return `<a href="${url}">${label}</a>`;
    });
}
function markdown(source) {
  const lines = source.replace(/<!--[\s\S]*?-->\n?/g, '').split('\n');
  const out = [];
  let i = 0;
  const starts = (l) => /^(#{1,3} |- |\| |\s*$)/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    const h = line.match(/^(#{1,3}) (.+)$/);
    if (h) {
      out.push(`<h${h[1].length} id="${slug(h[2])}">${inline(h[2])}</h${h[1].length}>`);
      i += 1;
    } else if (line.startsWith('- ')) {
      const items = [];
      while (i < lines.length && lines[i].startsWith('- ')) {
        let item = lines[i++].slice(2);
        while (i < lines.length && /^ {2}\S/.test(lines[i])) item += ` ${lines[i++].trim()}`;
        items.push(`<li>${inline(item)}</li>`);
      }
      out.push(`<ul>\n${items.join('\n')}\n</ul>`);
    } else if (line.startsWith('| ')) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++].split('|').slice(1, -1).map((c) => c.trim()));
      const [head, , ...body] = rows;
      out.push(`<div class="table"><table>\n<thead><tr>${head.map((c) => `<th scope="col">${inline(c)}</th>`).join('')}</tr></thead>\n<tbody>\n${
        body.map((r) => `<tr>${r.map((c, n) => (n === 0 ? `<th scope="row">${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('')}</tr>`).join('\n')}\n</tbody></table></div>`);
    } else {
      let p = line;
      i += 1;
      while (i < lines.length && !starts(lines[i])) p += ` ${lines[i++].trim()}`;
      out.push(`<p>${inline(p)}</p>`);
    }
  }
  return out.join('\n');
}

// ------------------------------------------------------------------ pages ---
const offers = read('src/shared/offers.ts');
const offer = (re) => { const m = offers.match(re); if (!m) throw new Error('prices not found in src/shared/offers.ts'); return m.slice(1); };
const [CREDITS, C_EUR, C_USD] = offer(/credits: \{ credits: (\d+), eur: ([\d.]+), usd: ([\d.]+) \}/);
const [L_EUR, L_USD] = offer(/licence: \{ eur: ([\d.]+), usd: ([\d.]+) \}/);
const PRICES = {
  CREDITS: Number(CREDITS).toLocaleString('en'), CREDITS_EUR: `€${C_EUR}`, CREDITS_USD: `$${C_USD}`,
  LICENCE_EUR: `€${L_EUR}`, LICENCE_USD: `$${L_USD}`,
};

const NAV = [['/#prices', 'Prices'], ['/support', 'Support'], ['/privacy', 'Privacy']];
const LEGAL = [['/privacy', 'Privacy policy'], ['/terms', 'Terms of service'], ['/refunds', 'Refunds'], ['/support', 'Support']];
const links = (list, here) => list.map(([href, label]) => `<a href="${href}"${href === here ? ' aria-current="page"' : ''}>${label}</a>`).join('\n      ');

const page = ({ path, title, description, body, home = false }) => mark(fill(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
  <title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="stylesheet" href="/site.css">
</head>
<body>
  <header class="wide">
    <a class="name" href="/">{{product}}</a>
    <nav aria-label="Main">
      ${links(NAV, path)}
    </nav>
  </header>
  <main${home ? '' : ' class="text"'}>
${body}
  </main>
  <footer class="wide">
    <nav aria-label="Legal">
      ${links(LEGAL, path)}
    </nav>
    <p>{{seller}}, {{address}}. {{vat}}<br>
    <a href="mailto:{{support}}">{{support}}</a>, {{phone}}</p>
    <p>Paddle.com is the Merchant of Record for all our orders.</p>
  </footer>
</body>
</html>
`));

const PAGES = [
  { path: '/privacy', source: 'docs/store/privacy-policy.md', description: 'What {{product}} sends, to whom, what it keeps and how to delete it.' },
  { path: '/terms', source: 'docs/store/terms.md', description: 'The contract between you and the makers of {{product}}.' },
  { path: '/refunds', source: 'docs/store/refunds.md', description: 'How refunds work for credits and the licence.' },
  { path: '/support', source: 'docs/store/support.md', description: 'How to reach us, and answers to common questions.' },
];

const files = new Map();
for (const { path, source, description } of PAGES) {
  const text = read(source);
  const title = /^# (.+)$/m.exec(text)[1];
  files.set(`${path.slice(1)}.html`, page({ path, title: `${title} · {{product}}`, description, body: markdown(fill(text)) }));
}
const store = details.storeUrl
  ? `<a class="button" href="${esc(details.storeUrl)}">Add to Chrome</a>`
  : '<span class="button soon">Coming to the Chrome Web Store</span>';
files.set('index.html', page({
  path: '/', home: true, title: '{{product}}: an AI agent for repetitive web tasks',
  description: 'An AI agent that does repetitive tasks on web pages for you, on the sites you allow. You see every step.',
  body: read('website/home.html').replace(/%(\w+)%/g, (_, key) => (key === 'STORE' ? store : PRICES[key] ?? (() => { throw new Error(`unknown %${key}%`); })())),
}));

const FONTS = [400, 500].flatMap((w) => ['latin', 'latin-ext'].map((s) => `space-grotesk-${s}-${w}-normal.woff2`));
const SHOTS = ['1-automations', '2-every-step', '3-your-approval', '4-collected-data'];
const write = (dir) => {
  mkdirSync(join(dir, 'site'), { recursive: true });
  for (const [name, html] of files) writeFileSync(join(dir, name), html);
  writeFileSync(join(dir, 'site.css'), read('website/site.css'));
  for (const f of FONTS) cpSync(at('node_modules/@fontsource/space-grotesk/files', f), join(dir, 'site', f));
  for (const s of SHOTS) cpSync(at('docs/store/screenshots/en', `${s}.png`), join(dir, 'site', `${s}.png`));
};

if (existsSync(DIST)) rmSync(DIST, { recursive: true });
write(DIST);
console.log(`Built ${files.size} pages in website/dist`);
// Not every seller has a VAT number, so that one may stay out.
const missing = [...blanks].filter((k) => k !== 'vat');
if (blanks.size) console.log(`Still blank in website/details.json: ${[...blanks].join(', ')}`);
if (!details.textsApproved) console.log('The texts are drafts: set "textsApproved" once the user and the lawyer have said yes.');

if (PUBLISH) {
  if (missing.length || !details.textsApproved) {
    console.error('Not copied: fill the blanks and get the texts approved first.');
    process.exit(1);
  }
  write(at('backend/hosting'));
  console.log('Copied to backend/hosting. Set LEGAL_PAGES to true in backend/hosting/config.js, then deploy hosting.');
}

if (process.argv.includes('--serve')) {
  const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };
  createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const file = resolve(DIST, `.${pathname === '/' ? '/index.html' : extname(pathname) ? pathname : `${pathname}.html`}`);
    if (!file.startsWith(DIST) || !existsSync(file)) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  }).listen(8898, '127.0.0.1', () => console.log('http://localhost:8898'));
}
