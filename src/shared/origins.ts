// Site allowlists, enforced in code (spec §5.2: guardrails never live only in
// the prompt). Matching ignores ports, the same rule Chrome's match patterns
// follow — and the reason permissionPattern() strips them.
// Pure: no chrome.* calls, so it runs in the SW, the offscreen loop and tests.
import type { Task } from './types';

// Hosts the extension talks to as a model provider, not as a site the agent
// works on. A grant for them is how BYOK reaches the API; it must never make
// the provider's own pages a place a conversation can drive.
export const PROVIDER_HOSTS = ['api.openai.com', 'generativelanguage.googleapis.com'];

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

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

// The sites a general conversation may use: every granted host permission,
// minus model-provider hosts and the hosted Worker. `patterns` is what
// chrome.permissions.getAll() returns ("https://acme.com/*"). The Worker is
// only dropped when it isn't loopback — in dev it shares `localhost` with the
// test site, and permissions can't tell ports apart.
export function approvedOrigins(patterns: readonly string[], workerUrl?: string): string[] {
  const excluded = new Set(PROVIDER_HOSTS);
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
    if (excluded.has(host)) continue;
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
