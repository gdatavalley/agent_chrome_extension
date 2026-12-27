// Provider interface + router (spec §7.6).
// Swapping models/providers must be a config change, not a code change: the
// own-key providers' addresses, headers and prices are in providers/index.ts.
import type { ModelConfig } from '../shared/types';
import { DEFAULT_MODEL } from '../shared/types';
import { msg, type Msg } from '../i18n/core';
import { UserError } from '../shared/messages';
import type { AgentAction, LabelAction, LabelResult, ModelResult } from './schemas';
import { AgentActionSchema, LabelSchema } from './schemas';
import { keyPaused, PausedError, type KeyProblem } from './paused';
import type { Effort, ProviderSpec } from './providers';
import { notOffered } from './catalog';
import { buildLabelMessages, buildMessages, type LabelInput, type PromptInput } from './prompts';
import { redactKeys, redactKeysDeep } from './redact';

export interface CallArgs {
  prompt: PromptInput;
  model: ModelConfig;
  signal?: AbortSignal;
}

// Collect data: name the fields of the lists code found (see prompts.ts).
export interface LabelCallArgs {
  label: LabelInput;
  model: ModelConfig;
  signal?: AbortSignal;
}

export interface Provider {
  id: string;
  call(args: CallArgs): Promise<ModelResult>;
  label(args: LabelCallArgs): Promise<LabelResult>;
}

// The first whole JSON object in what the model wrote. Models sometimes wrap
// it in other text, or write the same object twice.
export function jsonObject(raw: unknown): unknown {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    const end = objectEnd(text, start);
    if (end < 0) break;
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch { /* not JSON after all: try the next brace */ }
  }
  throw new Error('model returned no JSON object');
}

// Where the object opened at `start` closes, braces inside strings ignored;
// -1 if it never does.
function objectEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

export function parseAction(raw: unknown): AgentAction {
  // The model's output is data until zod says otherwise (§2.6).
  return AgentActionSchema.parse(jsonObject(raw));
}

export function parseLabel(raw: unknown): LabelAction {
  return LabelSchema.parse(jsonObject(raw));
}

// A call the provider (or our server) answered with an error. Only the status
// and the provider's short error code are kept: its message can repeat what
// was sent, part of the key included, so it is never read.
export class CallFailed extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    readonly retryAfterMs: number | undefined,
  ) {
    super(`model call failed: ${status}${code ? ` ${code}` : ''}`);
  }
}

// An answer the agent can't use. Shown with a text that fits the billing mode.
// The provider billed the call all the same, so its usage goes with it.
class Unreadable extends Error {
  constructor(readonly usage?: ModelResult['usage']) {
    super('unreadable answer');
  }
}

// What the user sees for an answer the agent couldn't use. The run still
// counts what it cost (loop.ts), so it matches the provider's bill.
export class UnusableAnswer extends UserError {
  constructor(m: Msg, readonly usage?: ModelResult['usage']) {
    super(m);
  }
}

// An error's code or type: a short name ("insufficient_quota", OpenCode's
// "CreditsError"), never anything that could hold a key or page text.
const CODE = /^[A-Za-z_]{1,48}$/;
const word = (v: unknown) => (typeof v === 'string' && CODE.test(v) ? v : undefined);
// Request fields that depend on the model: refusing one means "choose another
// model" (or turn the effort off), not a broken key.
const MODEL_FIELDS = new Set(['model', 'reasoning_effort', 'response_format']);

async function callFailed(res: Response): Promise<CallFailed> {
  let code: string | undefined;
  try {
    const err = (JSON.parse(await res.text()) as { error?: { code?: unknown; type?: unknown; param?: unknown; metadata?: unknown } }).error;
    // OpenAI names the field it refused in `param` ("reasoning_effort").
    const param = word(err?.param);
    // OpenRouter's codes are numbers; which details it adds says why. Only
    // the names of the fields are looked at, never their values.
    const meta = err?.metadata && typeof err.metadata === 'object' ? err.metadata : {};
    const budget = 'limit_usd' in meta || 'spend_usd' in meta;
    const moderation = 'flagged_input' in meta || 'reasons' in meta;
    code = param && MODEL_FIELDS.has(param) ? `unsupported:${param}`
      : budget ? 'budget'
        : moderation ? 'moderation'
          : word(err?.code) ?? word(err?.type);
  } catch { /* not JSON: the status says enough */ }
  return new CallFailed(res.status, code, retryAfter(res.headers));
}

function retryAfter(headers: Headers): number | undefined {
  const ms = Number(headers.get('retry-after-ms'));
  if (Number.isFinite(ms) && ms > 0) return ms;
  const value = headers.get('retry-after');
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

// Where one call goes and with which headers. `body` holds fields only that
// address takes (providers/index.ts); the request's own fields win over it.
interface Target {
  url: string;
  headers: Record<string, string>;
  body?: Record<string, unknown>;
  // How this address takes the reasoning effort (ProviderSpec.effort).
  effort?(effort: Effort): Record<string, unknown>;
  // The user's key: it goes in the headers and never in a body, whatever
  // the page or the instruction put there.
  secret?: string;
}

const openAiEffort = (effort: Effort) => ({ reasoning_effort: effort });

// --- chat completions: the format of OpenAI, our server and most others ---
async function completion(
  target: Target,
  model: ModelConfig,
  messages: Array<Record<string, unknown>>,
  signal: AbortSignal | undefined,
): Promise<{ content: unknown; usage: ModelResult['usage'] }> {
  const body = JSON.stringify({
    ...target.body,
    model: model.model,
    messages,
    // §7.4: pin low at tiers 2–3. 'off' omits the parameter for models that
    // reject it outright rather than ignoring it.
    ...(model.reasoningEffort !== 'off' ? (target.effort ?? openAiEffort)(model.reasoningEffort) : {}),
    response_format: { type: 'json_object' },
  });
  let res: Response;
  try {
    res = await fetch(target.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...target.headers },
      body: target.secret ? redactKeys(body, [target.secret]) : body,
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new UserError(msg('error.call.network'));
  }
  if (!res.ok) throw await callFailed(res);
  const data = await res.json().catch(() => {
    throw new Unreadable();
  });
  const cost = data.usage?.cost;
  return {
    content: data.choices?.[0]?.message?.content ?? '',
    usage: {
      prompt_tokens: data.usage?.prompt_tokens ?? 0,
      completion_tokens: data.usage?.completion_tokens ?? 0,
      prompt_tokens_details: data.usage?.prompt_tokens_details,
      ...(typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? { cost } : {}),
    },
  };
}

function parsed<T>(parse: () => T, usage: ModelResult['usage']): T {
  try {
    return parse();
  } catch {
    throw new Unreadable(usage);
  }
}

// What the model writes is typed into pages, opened as an address and stored
// in the run: a key in it goes nowhere.
async function chatCompletions(target: Target, args: CallArgs): Promise<ModelResult> {
  const { content, usage } = await completion(target, args.model, buildMessages(args.prompt), args.signal);
  return { action: redactKeysDeep(parsed(() => parseAction(content), usage)), usage };
}

async function labelCompletions(target: Target, args: LabelCallArgs): Promise<LabelResult> {
  const { content, usage } = await completion(target, args.model, buildLabelMessages(args.label), args.signal);
  return { label: redactKeysDeep(parsed(() => parseLabel(content), usage)), usage };
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

const refused = (err: unknown) => err instanceof PausedError && err.kind === 'auth';

// OpenCode answers 401 for an empty balance and for its spending limits
// too, and names which it is: no payment method or balance, the workspace's
// monthly limit, the member's own limit. Read in its server's source (release
// 1.4.0), as a test key can't be emptied.
const NO_FUNDS = new Set(['insufficient_quota', 'budget', 'CreditsError', 'MonthlyLimitError', 'UserLimitError']);
// OpenCode: a model the workspace turned off.
const MODEL_REFUSED = new Set(['model_not_found', 'ModelError']);

// What a failed own-key call says about the user's key or model, if anything.
export function ownKeyProblem(err: CallFailed): KeyProblem | null {
  const { status, code } = err;
  // A key's own spending limit counts as no funds: the fix is the same.
  if (status === 402 || (code && NO_FUNDS.has(code))) return 'balance';
  if (status === 404 || (code && MODEL_REFUSED.has(code)) || code?.startsWith('unsupported:')) return 'model';
  if (code === 'moderation') return null;
  if (status === 401 || status === 403) return 'refused';
  return null;
}

// The same, plus what only the provider's model list can tell: OpenRouter
// answers a model id it doesn't know with a bare 400.
export async function ownKeyProblemFor(spec: ProviderSpec, model: string, err: CallFailed): Promise<KeyProblem | null> {
  const problem = ownKeyProblem(err);
  if (problem) return problem;
  if (err.status === 400 && await notOffered(spec, model)) return 'model';
  return null;
}

async function ownKeyFailure(spec: ProviderSpec, model: string, err: unknown): Promise<never> {
  if (err instanceof Unreadable) throw new UnusableAnswer(msg('error.call.unreadableOwn'), err.usage);
  if (!(err instanceof CallFailed)) throw err;
  const problem = await ownKeyProblemFor(spec, model, err);
  if (problem) throw keyPaused(problem);
  if (err.code === 'moderation') throw new UserError(msg('error.call.blocked'));
  if (err.status === 429) throw new UserError(msg('error.call.busy'));
  throw new UserError(msg('error.call.failed', { status: err.status }));
}

// On credits our server answered: 402 and 401 are about our credits and the
// sign-in, never the user's own provider.
function creditsFailure(err: unknown): never {
  if (err instanceof Unreadable) throw new UnusableAnswer(msg('error.call.unreadable'), err.usage);
  if (!(err instanceof CallFailed)) throw err;
  if (err.status === 402) throw new PausedError('credits', 'out of credits');
  if (err.status === 401) throw new PausedError('auth', 'not accepted');
  if (err.status === 429) throw new UserError(msg('error.call.busy'));
  throw new UserError(msg('error.call.failed', { status: err.status }));
}

// Too many requests, or the provider briefly down: wait and try again. New
// and low-limit accounts hit 429 often. An empty balance is a 429 too, and
// waiting won't fix it.
const RETRY_STATUS = new Set([429, 500, 502, 503, 504, 529]);
const RETRIES = 3;
const LONGEST_WAIT_MS = 30_000;

export type Wait = (ms: number) => Promise<void>;
const sleep: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function withRetries<T>(call: () => Promise<T>, wait: Wait): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (err) {
      const retry = err instanceof CallFailed && RETRY_STATUS.has(err.status)
        && err.code !== 'insufficient_quota' && attempt < RETRIES;
      if (!retry) throw err;
      const delay = err.retryAfterMs ?? 2_000 * 2 ** attempt;
      if (delay > 2 * LONGEST_WAIT_MS) throw err;
      await wait(Math.min(delay, LONGEST_WAIT_MS));
    }
  }
}

// The user's own key, straight from the browser to the provider. The key goes
// to spec.url and nowhere else.
export function ownKeyProvider(spec: ProviderSpec, apiKey: string, options: { wait?: Wait } = {}): Provider {
  const target: Target = { url: spec.url, headers: spec.headers(apiKey), body: spec.body, effort: spec.effort, secret: apiKey };
  const wait = options.wait ?? sleep;
  const own = <T>(model: string, call: () => Promise<T>): Promise<T> =>
    withRetries(call, wait).catch((err: unknown) => ownKeyFailure(spec, model, err));
  return {
    id: spec.id,
    call: (args) => own(args.model.model, () => chatCompletions(target, args)),
    label: (args) => own(args.model.model, () => labelCompletions(target, args)),
  };
}

// The smallest real call, to check a key before it is saved (§10.5). Throws
// CallFailed when the provider says no.
export async function pingProvider(spec: ProviderSpec, apiKey: string, model: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(spec.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...spec.headers(apiKey) },
      body: JSON.stringify({ ...spec.body, model, messages: [{ role: 'user', content: 'ping' }] }),
    });
  } catch {
    throw new UserError(msg('error.call.network'));
  }
  if (!res.ok) throw await callFailed(res);
}

// accessToken is asked before every call: a token lasts 15 minutes and a run
// can last longer. Given the token that was refused, it returns a new one.
export function hostedProvider(
  workerUrl: string,
  accessToken: (rejected?: string) => Promise<string>,
): Provider {
  const url = `${workerUrl}/v1/chat/completions`;
  const attempt = <T>(call: (target: Target) => Promise<T>, token: string): Promise<T> =>
    call({ url, headers: bearer(token) }).catch(creditsFailure);
  const signed = async <T>(call: (target: Target) => Promise<T>): Promise<T> => {
    const token = await accessToken();
    try {
      return await attempt(call, token);
    } catch (err) {
      if (!refused(err)) throw err;
      return attempt(call, await accessToken(token));
    }
  };
  return {
    id: 'hosted',
    call: (args) => signed((target) => chatCompletions(target, args)),
    label: (args) => signed((target) => labelCompletions(target, args)),
  };
}

export { DEFAULT_MODEL };
