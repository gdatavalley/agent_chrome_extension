// What the proxy lets through to the model provider, and what it charges when
// the provider sends no usage. The client is not trusted: a request is rebuilt
// from the few fields the agent needs, and everything else is dropped. Before,
// the client's body was forwarded as-is, so `stream: true` (the reply could
// not be read, so nothing was charged), `n`, `service_tier`, tools or an
// unbounded output length all reached the provider at our expense.
import type { UsageObject } from './meter';

export interface ProxyLimits {
  maxMessages: number;
  /** Text characters across all messages. 250K characters stays under the
   *  provider's 272K-token long-context price step even at one token per
   *  character, so a request can never be billed at the higher rate. */
  maxInputChars: number;
  maxImages: number;
  /** Length of one image's data URL (base64). */
  maxImageChars: number;
  /** Output cap per call, reasoning included. */
  maxCompletionTokens: number;
}

export const DEFAULT_LIMITS: ProxyLimits = {
  maxMessages: 200,
  maxInputChars: 250_000,
  maxImages: 2,
  maxImageChars: 3_000_000,
  maxCompletionTokens: 8_000,
};

type Part =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'low' | 'high' | 'auto' } };
export interface CleanMessage { role: 'system' | 'developer' | 'user' | 'assistant'; content: string | Part[] }

export type Sanitized =
  | { ok: true; messages: CleanMessage[]; textChars: number; images: number }
  | { ok: false; status: 400 | 413; error: string };

const ROLES = new Set(['system', 'developer', 'user', 'assistant']);
const DETAILS = new Set(['low', 'high', 'auto']);
// Inline images only: a remote URL would make the provider fetch it for us.
const DATA_IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeMessages(body: unknown, limits: ProxyLimits = DEFAULT_LIMITS): Sanitized {
  const raw = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(raw) || raw.length === 0) return { ok: false, status: 400, error: 'messages required' };
  if (raw.length > limits.maxMessages) return { ok: false, status: 413, error: 'too many messages' };

  const messages: CleanMessage[] = [];
  let textChars = 0;
  let images = 0;
  for (const m of raw) {
    const role = (m as { role?: unknown })?.role;
    const content = (m as { content?: unknown })?.content;
    if (typeof role !== 'string' || !ROLES.has(role)) return { ok: false, status: 400, error: 'invalid message role' };
    if (typeof content === 'string') {
      textChars += content.length;
      messages.push({ role: role as CleanMessage['role'], content });
      continue;
    }
    if (!Array.isArray(content)) return { ok: false, status: 400, error: 'invalid message content' };
    const parts: Part[] = [];
    for (const p of content) {
      const type = (p as { type?: unknown })?.type;
      if (type === 'text' && typeof (p as { text?: unknown }).text === 'string') {
        const text = (p as { text: string }).text;
        textChars += text.length;
        parts.push({ type: 'text', text });
      } else if (type === 'image_url') {
        const img = (p as { image_url?: { url?: unknown; detail?: unknown } }).image_url;
        const url = img?.url;
        if (typeof url !== 'string' || url.length > limits.maxImageChars || !DATA_IMAGE.test(url)) {
          return { ok: false, status: 400, error: 'invalid image' };
        }
        images += 1;
        const detail = typeof img?.detail === 'string' && DETAILS.has(img.detail)
          ? img.detail as 'low' | 'high' | 'auto' : undefined;
        parts.push({ type: 'image_url', image_url: detail ? { url, detail } : { url } });
      } else {
        return { ok: false, status: 400, error: 'invalid content part' };
      }
    }
    messages.push({ role: role as CleanMessage['role'], content: parts });
  }
  if (textChars > limits.maxInputChars) return { ok: false, status: 413, error: 'prompt too large' };
  if (images > limits.maxImages) return { ok: false, status: 413, error: 'too many images' };
  return { ok: true, messages, textChars, images };
}

/** The request we send upstream: our model, our settings, the cleaned messages. */
export function upstreamBody(
  messages: CleanMessage[],
  model: string,
  reasoningEffort: string,
  limits: ProxyLimits = DEFAULT_LIMITS,
): Record<string, unknown> {
  return {
    model,
    messages,
    reasoning_effort: reasoningEffort,
    response_format: { type: 'json_object' },
    max_completion_tokens: limits.maxCompletionTokens,
    stream: false,
    store: false,
    // Without this, OpenAI saves most of every prompt for reuse and bills it at
    // 1.25x the input price, which our meter doesn't count. Almost nothing is
    // reused: the page changes every step, and the rest is under the minimum.
    prompt_cache_options: { mode: 'explicit' },
  };
}

/**
 * A deliberately high guess, used only when the provider's reply has no usage
 * (it always should with stream:false). About 3 characters per token, an
 * image at high detail, and room for reasoning.
 */
export function estimateUsage(textChars: number, images: number, replyChars: number): UsageObject {
  return {
    prompt_tokens: Math.ceil(textChars / 3) + images * 1_500,
    completion_tokens: Math.ceil(replyChars / 3) + 1_000,
  };
}

/** Usage as the provider reported it, or null when it is missing or malformed. */
export function readUsage(data: unknown): UsageObject | null {
  const u = (data as { usage?: unknown } | null)?.usage as Partial<UsageObject> | undefined;
  if (!u || typeof u.prompt_tokens !== 'number' || typeof u.completion_tokens !== 'number') return null;
  if (!Number.isFinite(u.prompt_tokens) || !Number.isFinite(u.completion_tokens)) return null;
  if (u.prompt_tokens < 0 || u.completion_tokens < 0) return null;
  return u as UsageObject;
}
