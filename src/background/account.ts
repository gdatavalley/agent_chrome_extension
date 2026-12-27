// Deleting the account, and erasing what the extension keeps on this computer
// (Settings › Account). GDPR makes both the user's right.
import { db } from '../memory/db';
import { deleteServerAccount } from '../llm/entitlement';
import { PausedError } from '../llm/paused';
import { UserError } from '../shared/messages';
import { PREF_KEYS } from '../ui/prefs';
import { msg } from '../i18n/core';
import { endAllRuns, refreshBadge } from './run-controller';

/**
 * Our server goes first. While it can't be reached nothing here is touched:
 * the user is still signed in and can try again.
 */
export async function deleteAccount(): Promise<null> {
  try {
    await deleteServerAccount();
  } catch (err) {
    throw err instanceof PausedError ? new UserError(msg('error.deleteSignIn')) : err;
  }
  return eraseThisComputer();
}

/** Everything but the language and the look, so the page that says it is done
 *  can be read. */
export async function eraseThisComputer(): Promise<null> {
  await endAllRuns();
  const kept = new Set<string>(Object.values(PREF_KEYS));
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) if (table.name !== 'settings') await table.clear();
    await db.settings.filter((row) => !kept.has(row.key)).delete();
  });
  await chrome.alarms.clearAll();
  await chrome.storage.session.clear();
  const { origins = [] } = await chrome.permissions.getAll();
  for (const origin of origins) {
    // One at a time: a development build can't give up the ones it requires.
    await chrome.permissions.remove({ origins: [origin] }).catch(() => {});
  }
  await refreshBadge();
  return null;
}
