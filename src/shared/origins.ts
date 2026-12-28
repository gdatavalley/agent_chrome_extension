// Site allowlists, enforced in code (spec §5.2: guardrails never live only in
// the prompt). Matching ignores ports, the same rule Chrome's match patterns
// follow — and the reason permissionPattern() strips them.
// Pure: no chrome.* calls, so it runs in the SW, the offscreen loop and tests.
import type { Task } from './types';

// Where model providers keep API keys: the addresses that receive them and the
// consoles that show and make them. The agent never works here, in any kind of
// run: a page there can show the user's key (work package E). A grant for an
// API host is how an own key reaches it, never a site the agent may drive.
// Subdomains count. Hand-kept: tests/origins.test.ts checks that every
// provider in src/llm/providers is covered, its address and its key page.
export const KEY_SITES = [
  'api.openai.com', 'platform.openai.com',
  'api.anthropic.com', 'console.anthropic.com', 'platform.claude.com',
  'generativelanguage.googleapis.com', 'aistudio.google.com', 'console.cloud.google.com',
  'openrouter.ai',
  'opencode.ai',
];

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

// "platform.openai.com." (a final dot) is the same place as without it.
function hostIsKeySite(host: string): boolean {
  const name = host.replace(/\.+$/, '');
  return KEY_SITES.some((site) => name === site || name.endsWith(`.${site}`));
}

// Pages a run may be on that aren't websites: blank tabs, pages a site made
// itself (data:, and blob: of a website) and Chrome's "can't reach" page.
const HARMLESS_SCHEMES = new Set(['about:', 'data:', 'chrome-error:']);

// Why a run must not stay on `url`, or null. Checked on every page a run
// perceives, before anything from it reaches a model.
export type OffLimits = { kind: 'key-site'; site: string } | { kind: 'browser-page' };

export function offLimits(url: string): OffLimits | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null; // nothing loaded yet
  }
  // blob:https://site/… belongs to that site; any other blob: doesn't.
  if (u.protocol === 'blob:') {
    const inner = url.slice('blob:'.length);
    return originKey(inner) == null ? { kind: 'browser-page' } : offLimits(inner);
  }
  if (u.protocol === 'http:' || u.protocol === 'https:') {
    return hostIsKeySite(u.hostname) ? { kind: 'key-site', site: u.hostname } : null;
  }
  return HARMLESS_SCHEMES.has(u.protocol) ? null : { kind: 'browser-page' };
}

export function isKeySite(url: string): boolean {
  return offLimits(url)?.kind === 'key-site';
}

// The first of an automation's sites that is a key site, as the user reads
// it ("platform.openai.com"), or null. Saving and starting refuse it.
export function firstKeySite(origins: readonly string[]): string | null {
  const found = origins.find((o) => isKeySite(o));
  return found ? displayOrigin(new URL(found).origin) : null;
}

// Scheme + host, no port: two origins that share this share a cookie jar.
export function originKey(urlOrOrigin: string): string | null {
  try {
    const u = new URL(urlOrOrigin);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return `${u.protocol}//${u.hostname}`;
  } catch {
    return null;
  }
}

// Does `url` fall inside any allowlist entry? Entries may be origins
// ("https://acme.com", "http://localhost:8899") or permission-pattern style
// ("https://*.acme.com", "https://*", "*://*", "<all_urls>"). Only http(s)
// URLs can ever be allowed — javascript:, file:, chrome: and data: never are.
export function originAllowed(url: string, allowlist: readonly string[]): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;

  for (const entry of allowlist) {
    if (entry === '<all_urls>') return true;
    const m = entry.match(/^(\*|https?):\/\/([^/]+)/);
    if (!m) continue;
    const scheme = m[1]!;
    const host = m[2]!.replace(/:\d+$/, '');
    if (scheme !== '*' && `${scheme}:` !== u.protocol) continue;
    if (host === '*') return true;
    if (host.startsWith('*.')) {
      const base = host.slice(2);
      if (u.hostname === base || u.hostname.endsWith(`.${base}`)) return true;
      continue;
    }
    if (host === u.hostname) return true;
  }
  return false;
}

// An automation's own sites. "acme.com" and "www.acme.com" are one site to
// whoever typed it, and a site listed as http may have moved to https. Any
// other host has to be listed.
export function onAutomationSite(url: string, origins: readonly string[]): boolean {
  if (originAllowed(url, origins)) return true;
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  const bare = (h: string) => h.replace(/^www\./, '');
  return origins.some((o) => {
    const listed = originKey(o);
    if (!listed) return false;
    const from = new URL(listed);
    return bare(from.hostname) === bare(host)
      && (url.startsWith('https://') || (from.protocol === 'http:' && url.startsWith('http://')));
  });
}

// The sites a general conversation may use: every granted host permission,
// minus the key sites and the hosted Worker. `patterns` is what
// chrome.permissions.getAll() returns ("https://acme.com/*"). The Worker is
// only dropped when it isn't loopback — in dev it shares `localhost` with the
// test site, and permissions can't tell ports apart.
export function approvedOrigins(patterns: readonly string[], workerUrl?: string): string[] {
  const excluded = new Set<string>();
  if (workerUrl) {
    try {
      const host = new URL(workerUrl).hostname;
      if (!LOOPBACK.has(host)) excluded.add(host);
    } catch { /* malformed setting — nothing extra to drop */ }
  }
  const out: string[] = [];
  for (const pattern of patterns) {
    if (pattern === '<all_urls>') {
      out.push('<all_urls>');
      continue;
    }
    const m = pattern.match(/^(\*|https?):\/\/([^/]+)/);
    if (!m) continue;
    const host = m[2]!.replace(/:\d+$/, '');
    if (excluded.has(host) || hostIsKeySite(host.replace(/^\*\./, ''))) continue;
    const origin = `${m[1]}://${host}`;
    if (!out.includes(origin)) out.push(origin);
  }
  return out;
}

// Every origin an automation may use: where it starts, plus any extras the
// user listed (§5.2 domain allowlist per session).
export function taskOrigins(task: Pick<Task, 'site' | 'extraSites'>): string[] {
  const start = new URL(task.site).origin;
  return [...new Set([start, ...(task.extraSites ?? [])])];
}

// Chrome match patterns don't support ports — strip them for permission ops.
export function permissionPattern(siteOrOrigin: string): string {
  const u = new URL(siteOrOrigin);
  return `${u.protocol}//${u.hostname}/*`;
}

// "https://acme.com" → "acme.com"; how origins read in the UI.
export function displayOrigin(origin: string): string {
  return origin.replace(/^[a-z*]+:\/\//, '').replace(/\/\*?$/, '');
}
