// Provider interface + router (spec §7.6).
// Swapping models/providers must be a config change, not a code change.
// Model IDs and prices come from remote config with DEFAULT_MODEL as the
// fallback — never a constant in code paths.
import type { ModelConfig } from '../shared/types';
import { DEFAULT_MODEL } from '../shared/types';
import type { AgentAction, LabelAction, LabelResult, ModelResult } from './schemas';
import { AgentActionSchema, LabelSchema } from './schemas';
import { buildLabelMessages, buildMessages, type LabelInput, type PromptInput } from './prompts';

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

export class PausedError extends Error {
  constructor(public kind: 'credits' | 'auth', message: string) {
    super(message);
  }
}

export interface Provider {
  id: string;
  call(args: CallArgs): Promise<ModelResult>;
  label(args: LabelCallArgs): Promise<LabelResult>;
}

function jsonObject(raw: unknown): unknown {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`model returned no JSON object: ${text.slice(0, 120)}`);
  return JSON.parse(match[0]);
}

export function parseAction(raw: unknown): AgentAction {
  // The model's output is data until zod says otherwise (§2.6).
  return AgentActionSchema.parse(jsonObject(raw));
}

export function parseLabel(raw: unknown): LabelAction {
  return LabelSchema.parse(jsonObject(raw));
}

// --- OpenAI-compatible chat-completions call (BYOK direct / hosted proxy) ---
async function completion(
  url: string,
  headers: Record<string, string>,
  model: ModelConfig,
  messages: Array<Record<string, unknown>>,
  signal: AbortSignal | undefined,
): Promise<{ content: unknown; usage: ModelResult['usage'] }> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({
      model: model.model,
      messages,
      // §7.4: pin low at tiers 2–3. 'off' omits the parameter for models that
      // reject it outright rather than ignoring it.
      ...(model.reasoningEffort !== 'off'
        ? { reasoning_effort: model.reasoningEffort }
        : {}),
      response_format: { type: 'json_object' },
    }),
    signal,
  });
  if (res.status === 402) throw new PausedError('credits', 'out of credits');
  if (res.status === 401) throw new PausedError('auth', 'token expired');
  if (!res.ok) throw new Error(`model call failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return {
    content: data.choices?.[0]?.message?.content ?? '',
    usage: {
      prompt_tokens: data.usage?.prompt_tokens ?? 0,
      completion_tokens: data.usage?.completion_tokens ?? 0,
      prompt_tokens_details: data.usage?.prompt_tokens_details,
    },
  };
}

export async function chatCompletions(
  url: string,
  headers: Record<string, string>,
  args: CallArgs,
): Promise<ModelResult> {
  const { content, usage } = await completion(url, headers, args.model, buildMessages(args.prompt), args.signal);
  return { action: parseAction(content), usage };
}

export async function labelCompletions(
  url: string,
  headers: Record<string, string>,
  args: LabelCallArgs,
): Promise<LabelResult> {
  const { content, usage } = await completion(url, headers, args.model, buildLabelMessages(args.label), args.signal);
  return { label: parseLabel(content), usage };
}

export function openAiProvider(apiKey: string): Provider {
  const url = 'https://api.openai.com/v1/chat/completions';
  const headers = { authorization: `Bearer ${apiKey}` };
  return {
    id: 'openai',
    call: (args) => chatCompletions(url, headers, args),
    label: (args) => labelCompletions(url, headers, args),
  };
}

export function hostedProvider(workerUrl: string, accessToken: string): Provider {
  const url = `${workerUrl}/v1/chat/completions`;
  const headers = { authorization: `Bearer ${accessToken}` };
  return {
    id: 'hosted',
    call: (args) => chatCompletions(url, headers, args),
    label: (args) => labelCompletions(url, headers, args),
  };
}

export { DEFAULT_MODEL };
