// Why a run is waiting for the user before it can call the model.
import type { RunState } from '../shared/types';

export type PauseKind =
  | 'credits' // none left
  | 'licence' // own key: the free run is used and there is no licence
  | 'auth' // not signed in, or the session expired
  | 'key'; // own key: missing, or the provider refused it

export class PausedError extends Error {
  constructor(public kind: PauseKind, message: string) {
    super(message);
  }
}

// run.error for a key problem. It shares paused:auth with a sign-in, and the
// panel reads this to show the right one.
export const KEY_PROBLEM = 'key:';

export function pausedAs(err: PausedError): { state: RunState; error: string } {
  switch (err.kind) {
    case 'credits': return { state: 'paused:credits', error: err.message };
    case 'licence': return { state: 'paused:licence', error: err.message };
    case 'auth': return { state: 'paused:auth', error: err.message };
    case 'key': return { state: 'paused:auth', error: `${KEY_PROBLEM} ${err.message}` };
  }
}
