// The sign-in session: two tokens that give access to the user's credits.
// Stored encrypted, the same way as own API keys (work package E); only
// `entitlement.signedIn` says, unencrypted, whether there is one, for the
// pages that show it. Reading never writes: a page that only looks must not
// change what is stored.
import { getSetting, setSetting } from '../memory/db';
import { decryptText, encryptText } from '../shared/crypto';

export interface Session {
  access: string;
  refresh: string;
}

type Sealed = { ciphertext: number[]; iv: number[] };

const SEALED = 'entitlement.session';
// Where versions before this one kept the tokens, unencrypted.
const OLD_ACCESS = 'entitlement.accessToken';
const OLD_REFRESH = 'entitlement.refreshToken';

async function oldSession(): Promise<Session | null> {
  const refresh = await getSetting<string | null>(OLD_REFRESH, null);
  if (!refresh) return null;
  return { access: (await getSetting<string | null>(OLD_ACCESS, null)) ?? '', refresh };
}

export async function readSession(): Promise<Session | null> {
  const sealed = await getSetting<Sealed | null>(SEALED, null);
  if (!sealed) return oldSession();
  try {
    const session = JSON.parse(await decryptText(sealed.ciphertext, sealed.iv)) as Session;
    return typeof session?.refresh === 'string' ? session : null;
  } catch {
    return null; // can't be read here any more: as good as signed out
  }
}

export async function writeSession(session: Session | null): Promise<void> {
  await setSetting(SEALED, session ? await encryptText(JSON.stringify(session)) : null);
  await setSetting('entitlement.signedIn', session != null);
  await setSetting(OLD_ACCESS, null);
  await setSetting(OLD_REFRESH, null);
}

// Whether there is a session, without decrypting it.
export async function hasSession(): Promise<boolean> {
  return (await getSetting<boolean>('entitlement.signedIn', false)) === true
    || (await getSetting<string | null>(OLD_REFRESH, null)) != null;
}

// Signed in on an earlier version: encrypt the tokens it left. Run when the
// extension is updated and when Chrome starts.
export async function sealOldSession(): Promise<void> {
  if (await getSetting<Sealed | null>(SEALED, null)) return;
  const old = await oldSession();
  if (old) await writeSession(old);
}
