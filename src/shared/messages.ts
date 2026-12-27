// Typed message contracts between surfaces (spec §6.2 shared/messages.ts).
// UI and the offscreen loop talk to the service worker; the SW is a thin
// router and holds no state (§2.1). Live UI state flows through Dexie
// liveQuery, not through messages — messages are commands and CDP transport.
import type { GateKind, PickedColumn, ProviderId, RunState, Task } from './types';
import { inEnglish, tm, type Msg } from '../i18n/core';

export type Request =
  | { type: 'cdp:exec'; runId: string; tabId: number; method: string; params?: Record<string, unknown> }
  | { type: 'run:start'; taskId: string; setup?: boolean }
  | { type: 'run:stop'; runId: string }
  | { type: 'run:stopAll' }
  | { type: 'run:resume'; runId: string }
  | { type: 'run:delete'; runId: string }
  | { type: 'general:start'; instruction: string; readOnly: boolean; collect?: boolean }
  | { type: 'general:send'; runId: string; text: string }
  | { type: 'general:collect'; runId: string; on: boolean }
  // Collect data: the column picker's answers, and the table's own actions.
  | { type: 'collect:confirm'; runId: string; columns: PickedColumn[]; key?: string | null; maxNew?: number }
  | { type: 'collect:relabel'; runId: string; next?: boolean; hint?: string }
  | { type: 'collect:cancel'; runId: string }
  | { type: 'dataset:clear'; datasetId: string }
  | { type: 'run:show-me'; runId: string }
  | { type: 'gate:resolve'; gateId: string; approved: boolean }
  | { type: 'task:save'; task: Task }
  // Saved before the column-setup run, so that run has a task to drive.
  | { type: 'task:draft'; task: Task }
  | { type: 'task:cancelDraft'; taskId: string }
  | { type: 'task:delete'; taskId: string }
  | { type: 'memory:forget'; taskId: string }
  | { type: 'permissions:request'; origin: string }
  | { type: 'permissions:revoke'; origin: string }
  | { type: 'keys:add'; provider: ProviderId; key: string; billingEnabledConfirmed?: boolean }
  | { type: 'keys:test'; keyId: string }
  | { type: 'keys:delete'; keyId: string }
  // The account on our server and everything here, or only everything here.
  | { type: 'account:signOut' }
  | { type: 'account:delete' }
  | { type: 'data:erase' }
  | { type: 'panel:watch'; runId: string }
  | { type: 'loop:exited'; runId: string }
  | { type: 'run:gated'; runId: string }
  | {
      type: 'dev:command';
      command: {
        kind: string;
        task?: Record<string, unknown>;
        mode?: 'mock' | 'byok' | 'hosted';
        instruction?: string; // generalStart
        readOnly?: boolean; // generalStart
        runId?: string; // generalSend (default: the latest conversation)
        text?: string; // generalSend
        collect?: boolean; // generalStart
        taskId?: string; // collectRun
        columns?: PickedColumn[]; // collectConfirm (default: the picker's ticked columns)
        setting?: string; // setSetting
        value?: unknown; // setSetting
      };
    }
  | { type: 'dev:report'; payload: unknown };

// errorMsg, when there is one, is the error as a key, so the page shows it
// in its own language; error is the English, for logs and old pages.
export type Response<T = unknown> =
  | { ok: true; result: T }
  | { ok: false; error: string; errorMsg?: Msg };

// An error meant for the user. The service worker throws it, or returns
// fail() from a command; the page that sent the command reads it translated.
export class UserError extends Error {
  constructor(readonly msg: Msg) {
    super(inEnglish(msg));
  }
}

export interface Failure {
  error?: string;
  errorMsg?: Msg;
}

export function fail(m: Msg): { error: string; errorMsg: Msg } {
  return { error: inEnglish(m), errorMsg: m };
}

// A command's { error } result as something to throw.
export function failure(out: Failure): Error {
  return out.errorMsg ? new UserError(out.errorMsg) : new Error(out.error);
}

export async function send<T = unknown>(msg: Request): Promise<T> {
  const res = (await chrome.runtime.sendMessage(msg)) as Response<T>;
  if (!res || typeof res !== 'object' || !('ok' in res)) {
    throw new Error(`no response for ${msg.type}`);
  }
  if (!res.ok) throw new Error(tm(res.errorMsg, res.error));
  return res.result;
}

// SW → offscreen notifications (detached debugger, abort).
export type SwEvent =
  | { type: 'loop:start'; runId: string }
  | { type: 'run:detached'; runId: string; reason: string }
  | { type: 'run:abort'; runId: string }
  | { type: 'run:resume-loop'; runId: string }
  | { type: 'gate:resolved'; runId: string; gateId: string; approved: boolean };

export type RunStateChanged = { runId: string; state: RunState };
export type { GateKind };
