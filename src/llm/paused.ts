// Why a run is waiting for the user before it can call the model.
import type { RunState } from '../shared/types';

export type PauseKind =
  | 'credits' // none left
  | 'licence' // own key: the free run is used and there is no licence
  | 'auth' // not signed in, or the session expired
  | 'key'; // own key: see KeyProblem

// What is wrong with the user's own key. Each one has its own text in the
// side panel, and none of them offers our credits.
export type KeyProblem =
  | 'missing' // no key saved
  | 'refused' // the provider doesn't accept the key
  | 'balance' // the provider account has no money left
  | 'model'; // the provider won't run the chosen model with our settings

const KEY_PROBLEMS: readonly KeyProblem[] = ['missing', 'refused', 'balance', 'model'];

export class PausedError extends Error {
  constructor(public kind: PauseKind, message: string) {
    super(message);
  }
}

export const keyPaused = (problem: KeyProblem) => new PausedError('key', problem);

// run.error for a key problem: "key: balance". It shares paused:auth with a
// sign-in, and the panel reads this to show the right one.
export const KEY_PROBLEM = 'key:';

export function pausedAs(err: PausedError): { state: RunState; error: string } {
  switch (err.kind) {
    case 'credits': return { state: 'paused:credits', error: err.message };
    case 'licence': return { state: 'paused:licence', error: err.message };
    case 'auth': return { state: 'paused:auth', error: err.message };
    case 'key': return { state: 'paused:auth', error: `${KEY_PROBLEM} ${err.message}` };
  }
}

// The problem a run.error names. Runs paused before the reasons existed
// carry an English sentence instead.
export function keyProblemOf(error: string | undefined): KeyProblem | null {
  if (!error?.startsWith(KEY_PROBLEM)) return null;
  const rest = error.slice(KEY_PROBLEM.length).trim();
  if ((KEY_PROBLEMS as readonly string[]).includes(rest)) return rest as KeyProblem;
  return rest.startsWith('no API key') ? 'missing' : 'refused';
}
