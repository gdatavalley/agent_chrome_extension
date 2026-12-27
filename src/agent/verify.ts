// Post-action verification (spec §3.3 — "action fired, nothing happened" is
// fixed by verification, not more observation) and the race-condition fix:
// wait 800ms, retry the identical observation.
import { cdpExec } from './cdp';

export const WAIT_RETRY_MS = 800;

export async function evaluate<T = unknown>(runId: string, tabId: number, expression: string): Promise<T | undefined> {
  const res = await cdpExec<{ result?: { value?: T } }>(
    runId, tabId, 'Runtime.evaluate', { expression, returnByValue: true },
  );
  return res.result?.value;
}

export async function verifyWithRetry(
  runId: string,
  tabId: number,
  expression: string,
  retries = 1,
): Promise<boolean> {
  const check = async () => (await evaluate<boolean>(runId, tabId, expression)) === true;
  if (await check()) return true;
  for (let i = 0; i < retries; i++) {
    await new Promise((r) => setTimeout(r, WAIT_RETRY_MS));
    if (await check()) return true;
  }
  return false;
}

// A cheap fingerprint of the page, taken before and after an action: did
// ANYTHING move? Typing, ticking a box, choosing an option and scrolling
// change no text, so the fields' contents and the scroll position are in it
// too. Focus isn't: a button that does nothing still takes the focus. Field
// contents go in as one number, so no value leaves the page; a password
// field adds only its length.
export const PAGE_PROBE = `(() => {
  let h = 0;
  const add = (s) => { for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; h = (h * 31 + 7) | 0; };
  for (const f of document.querySelectorAll('input, textarea, select')) {
    if (f.type === 'checkbox' || f.type === 'radio') add(f.checked ? '1' : '0');
    else if (f.type === 'password') add(String(f.value.length));
    else add(String(f.value));
  }
  return [location.href, document.title, document.body.innerText.length, h,
    Math.round(scrollX) + ',' + Math.round(scrollY)].join('|');
})()`;

export async function pageMutationProbe(runId: string, tabId: number): Promise<string> {
  return (await evaluate<string>(runId, tabId, PAGE_PROBE)) ?? '';
}
