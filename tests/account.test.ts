// Deleting the account and erasing this computer: what goes, what stays, and
// in which order. The server's side is tested in backend/src; that no loop is
// left running is checked in a real browser.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const order: string[] = [];
  const table = (name: string) => ({
    name,
    rows: new Map<string, { key: string; value?: unknown }>(),
    clear: async () => { order.push(`clear ${name}`); },
    filter(keep: (row: { key: string }) => boolean) {
      return { delete: async () => { for (const [k, row] of this.rows) if (keep(row)) this.rows.delete(k); } };
    },
  });
  const settings = table('settings');
  const tables = [table('runs'), table('tasks'), table('keys'), table('rows'), settings];
  return { order, settings, tables };
});
vi.mock('../src/memory/db', () => ({
  db: { tables: h.tables, settings: h.settings, transaction: (_mode: string, _tables: unknown, work: () => Promise<void>) => work() },
  getSetting: async (key: string, fallback: unknown) => h.settings.rows.get(key)?.value ?? fallback,
  setSetting: async (key: string, value: unknown) => { h.settings.rows.set(key, { key, value }); },
}));
vi.mock('../src/background/run-controller', () => ({
  endAllRuns: async () => { h.order.push('end runs'); },
  refreshBadge: async () => { h.order.push('badge'); },
}));

import { deleteAccount, eraseThisComputer } from '../src/background/account';

let removed: string[];
const put = (key: string, value: unknown) => h.settings.rows.set(key, { key, value });
const server = (reply: (path: string, method: string) => Response | Error) => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const path = url.replace('https://api.test', '');
    h.order.push(`${init.method} ${path}`);
    const out = reply(path, init.method ?? 'GET');
    if (out instanceof Error) throw out;
    return out;
  });
};
const said = (p: Promise<unknown>) => p.then(() => 'ok', (err: Error) => err.message);

beforeEach(() => {
  h.order.length = 0;
  h.settings.rows.clear();
  removed = [];
  put('backend.workerUrl', 'https://api.test');
  put('entitlement.accessToken', 'access-0');
  put('entitlement.refreshToken', 'refresh-0');
  put('entitlement.expiresAt', Date.now() + 600_000);
  put('entitlement.creditsRemaining', 12);
  put('llm.mode', 'hosted');
  put('crypto:data-key', {});
  put('ui.language', 'it');
  put('ui.theme', 'dark');
  vi.stubGlobal('chrome', {
    alarms: { clearAll: async () => { h.order.push('alarms'); } },
    storage: { session: { clear: async () => { h.order.push('session'); } } },
    permissions: {
      getAll: async () => ({ origins: ['https://required.test/*', 'https://acme.com/*', 'https://shop.example/*'] }),
      remove: async ({ origins: [origin] }: { origins: [string] }) => {
        if (origin.includes('required')) throw new Error('You cannot remove required permissions.');
        removed.push(origin);
      },
    },
  });
});

describe('deleting the account', () => {
  it('deletes it on our server, then everything on this computer', async () => {
    server(() => new Response('{"deleted":true}'));
    await deleteAccount();
    expect(h.order).toEqual([
      'DELETE /v1/me', 'end runs', 'clear runs', 'clear tasks', 'clear keys', 'clear rows', 'alarms', 'session', 'badge',
    ]);
    expect([...h.settings.rows.keys()]).toEqual(['ui.language', 'ui.theme']);
    expect(removed).toEqual(['https://acme.com/*', 'https://shop.example/*']);
  });

  it('touches nothing here while our server cannot be reached', async () => {
    const before = [...h.settings.rows.keys()];
    for (const reply of [new TypeError('Failed to fetch'), new Response('{}', { status: 500 }), new Response('{}', { status: 429 })]) {
      server(() => reply);
      expect(await said(deleteAccount())).toMatch(/didn’t answer/);
    }
    expect(h.order.filter((step) => step !== 'DELETE /v1/me')).toEqual([]);
    expect([...h.settings.rows.keys()]).toEqual(before);
    expect(h.settings.rows.get('entitlement.refreshToken')?.value).toBe('refresh-0');
  });

  it('asks for a sign-in when the session is over, and deletes nothing', async () => {
    server(() => new Response('{}', { status: 401 }));
    expect(await said(deleteAccount())).toMatch(/Sign in again, then delete your account/);
    expect(h.order).toEqual(['DELETE /v1/me', 'POST /auth/refresh']);
    expect(h.settings.rows.get('llm.mode')?.value).toBe('hosted');
  });
});

it('signed out, only this computer is erased and our server is not called', async () => {
  server(() => new Error('not expected'));
  await eraseThisComputer();
  expect(h.order[0]).toBe('end runs');
  expect(h.order.some((step) => step.includes('/v1/'))).toBe(false);
  expect([...h.settings.rows.keys()]).toEqual(['ui.language', 'ui.theme']);
});
