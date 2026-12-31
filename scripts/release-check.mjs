// Release check: inspects the production build in .output/chrome-mv3 and
// refuses anything that must not reach the Chrome Web Store. `npm run zip`
// runs it after packaging; run it alone with `npm run release:check`.
//
//   node scripts/release-check.mjs            checks the build
//   node scripts/release-check.mjs --release  also requires the store-only
//                                             items (server URL, name, icon)
//
// It never prints secrets: the .env key is only compared, never shown.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const OUT = '.output/chrome-mv3';
const RELEASE = process.argv.includes('--release');

const failures = [];
const warnings = [];
const fail = (m) => failures.push(m);
const warn = (m) => (RELEASE ? failures : warnings).push(m);

if (!existsSync(join(OUT, 'manifest.json'))) {
  console.error(`No production build in ${OUT}. Run npm run build (or npm run zip) first.`);
  process.exit(1);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk(OUT);
const textFiles = files.filter((f) => /\.(js|mjs|html|css|json)$/.test(f));
const text = new Map(textFiles.map((f) => [f, readFileSync(f, 'utf8')]));

// ------------------------------------------------------------- manifest ---
const manifest = JSON.parse(text.get(join(OUT, 'manifest.json')));
const EXPECTED_PERMISSIONS = [
  'alarms', 'debugger', 'notifications', 'offscreen', 'sidePanel', 'storage', 'unlimitedStorage',
];
const perms = [...(manifest.permissions ?? [])].sort();
if (JSON.stringify(perms) !== JSON.stringify(EXPECTED_PERMISSIONS)) {
  fail(`permissions changed: ${perms.join(', ')} (expected ${EXPECTED_PERMISSIONS.join(', ')}); update docs/store/permission-justifications.md and this list together`);
}
if ((manifest.host_permissions ?? []).length > 0) fail(`host_permissions must be empty, found ${manifest.host_permissions.join(', ')}`);
const optional = manifest.optional_host_permissions ?? [];
if (JSON.stringify(optional) !== JSON.stringify(['https://*/*'])) fail(`optional_host_permissions must be only https://*/*, found ${optional.join(', ')}`);

const enMessages = JSON.parse(readFileSync('public/_locales/en/messages.json', 'utf8'));
const name = enMessages.extName?.message ?? manifest.name;
if (/\(dev\)|\bdev\b/i.test(name)) warn(`extension name is still "${name}"`);
if (manifest.version === '0.0.0') warn('version is 0.0.0 (set "version" in package.json)');

// The WXT starter's icons: still in place until the real icon lands.
const PLACEHOLDER_ICONS = new Set(['9a51ba4154a72f2d', '58eddff80c85c1aa', 'df3d956fea6bd2a6', '3c09dff4ead132af', '209c124e64afca9f']);
const iconHashes = Object.values(manifest.icons ?? {}).map((p) =>
  createHash('sha256').update(readFileSync(join(OUT, p))).digest('hex').slice(0, 16));
if (iconHashes.some((h) => PLACEHOLDER_ICONS.has(h))) warn('icons are still the WXT placeholder');
if (files.some((f) => f.endsWith('wxt.svg'))) warn('the WXT starter logo (wxt.svg) is still in the build');

// ------------------------------------------------- dev-only code and data ---
// Markers that only exist in dev-only code. Any of them in a production
// bundle means a dev branch was not dropped.
const DEV_MARKERS = [
  ['mock provider', /mockProvider|\[escalate\]|\[stuck\]/],
  ['test-only server routes', /\/test\/(confirm|credits|balance)/],
  ['E2E harness commands', /__devCommand|hostedSignin|resumeLatest/],
  ['harness ports', /localhost:(8787|8899)|:9223\b/],
  ['dev key variable', /WXT_OPENAI_API_KEY/],
];
for (const [label, re] of DEV_MARKERS) {
  const hits = [...text].filter(([, s]) => re.test(s)).map(([f]) => relative(OUT, f));
  if (hits.length) fail(`${label} found in ${hits.join(', ')}`);
}

// API keys in every provider's format, and every key in .env by value. The
// "sk-" form covers OpenAI, Anthropic (sk-ant-), OpenRouter (sk-or-v1-) and
// others that copy it; OpenCode's start with "oc_".
const KEY_FORMATS = [
  ['an "sk-" API key', /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{20,}/],
  ['a Google API key', /(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{35}/],
  ['a Google API key', /(?<![A-Za-z0-9])AQ\.[A-Za-z0-9_-]{40,}/],
  ['an OpenCode API key', /(?<![A-Za-z0-9])oc_[A-Za-z0-9]{2,8}_[A-Za-z0-9]{8,}_[A-Za-z0-9]{20,}/],
];
for (const [f, s] of text) {
  for (const [what, re] of KEY_FORMATS) if (re.test(s)) fail(`something that looks like ${what} is in ${relative(OUT, f)}`);
}
if (existsSync('.env')) {
  const env = readFileSync('.env', 'utf8');
  for (const m of env.matchAll(/^(?:WXT_)?[A-Z_]*KEY=["']?([^"'\r\n]+)["']?\s*$/gm)) {
    const secret = m[1];
    if (secret.length >= 12 && [...text.values()].some((s) => s.includes(secret))) {
      fail('a key from .env is inside the build (value not shown)');
    }
  }
}

// ------------------------------------------------------- server address ---
const workerUrl = process.env.WXT_WORKER_URL ?? '';
if (!workerUrl) {
  warn('WXT_WORKER_URL was not set for this build: credits and sign-in have no server');
} else if (!/^https:\/\//.test(workerUrl) || /localhost|127\.0\.0\.1/.test(workerUrl)) {
  warn(`WXT_WORKER_URL must be a public https address, got ${workerUrl}`);
} else if (![...text.values()].some((s) => s.includes(workerUrl))) {
  fail(`WXT_WORKER_URL (${workerUrl}) is set but not in the build: rebuild with it set`);
}

// -------------------------------------------------------------- website ---
// Without the address the links to the privacy policy, terms, refunds and
// support don't show. For a release the pages must also be online.
const siteUrl = (process.env.WXT_SITE_URL ?? '').replace(/\/+$/, '');
if (!siteUrl) {
  warn('WXT_SITE_URL was not set for this build: no links to the privacy policy, terms, refunds and support');
} else if (!/^https:\/\//.test(siteUrl)) {
  warn(`WXT_SITE_URL must be a public https address, got ${siteUrl}`);
} else if (![...text.values()].some((s) => s.includes(siteUrl))) {
  fail(`WXT_SITE_URL (${siteUrl}) is set but not in the build: rebuild with it set`);
} else if (RELEASE) {
  await Promise.all(['privacy', 'terms', 'refunds', 'support'].map(async (page) => {
    const ok = await fetch(`${siteUrl}/${page}`).then((r) => r.ok).catch(() => false);
    if (!ok) fail(`${siteUrl}/${page} doesn't open`);
  }));
}

// --------------------------------------------------------------- report ---
const bytes = files.reduce((n, f) => n + statSync(f).size, 0);
console.log(`Release check: ${files.length} files, ${(bytes / 1024 / 1024).toFixed(2)} MB in ${OUT}`);
console.log(`  name "${name}", version ${manifest.version}`);
console.log(`  permissions: ${perms.join(', ')}; optional hosts: ${optional.join(', ')}`);
for (const w of warnings) console.log(`  ! ${w} (required for --release)`);
if (failures.length) {
  console.log('\nNOT READY TO SUBMIT:');
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log(RELEASE ? '\nReady to submit.' : '\nBuild is clean. Run with --release for the store-only checks.');
