// The Chrome profiles web-ext makes for a test browser (tmp-web-ext-* in the
// temp folder). web-ext deletes one when its browser exits normally, but not
// when the browser is killed (as the E2E run does) or a file is still locked.
// A profile keeps what the test browser cached and stored: keys added in a
// `real:` check, encrypted with a secret kept in the same profile, and the
// development build of the paid `real` scenario, which holds the .env OpenAI
// key in plain text. So each run removes the profiles it made, once its
// browsers have exited. Only profiles that loaded this project's extension
// are touched: another project's test browser may be running.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OURS = /agent_chrome_extension|prod-real-|prod-secrets-|chrome-mv3/;

export function profilesNow() {
  try {
    return new Set(readdirSync(tmpdir()).filter((name) => name.startsWith('tmp-web-ext-')));
  } catch {
    return new Set();
  }
}

function loadedOurs(dir) {
  for (const file of ['Default/Secure Preferences', 'Default/Preferences']) {
    try {
      if (OURS.test(readFileSync(join(dir, file), 'utf8'))) return true;
    } catch { /* not written yet */ }
  }
  return false;
}

// Removes the profiles made since `before` that loaded this extension, trying
// again for a few seconds while Chrome lets go of its files. Returns how many
// are still there.
export async function removeNewProfiles(before) {
  const ours = [...profilesNow()].filter((name) => !before.has(name) && loadedOurs(join(tmpdir(), name)));
  let left = ours;
  for (let attempt = 0; attempt < 5 && left.length; attempt++) {
    if (attempt) await new Promise((ok) => setTimeout(ok, 1500));
    for (const name of left) {
      try { rmSync(join(tmpdir(), name), { recursive: true, force: true, maxRetries: 2 }); } catch { /* locked: next attempt */ }
    }
    const now = profilesNow();
    left = left.filter((name) => now.has(name));
  }
  return left.length;
}
