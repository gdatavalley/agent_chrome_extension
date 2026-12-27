// LLM provider resolution, shared by the offscreen loop host.
// Mode lives in settings: 'mock' (dev builds only; production builds leave the
// mock out entirely), 'byok' (direct to provider, §8.1), 'hosted' (via our
// server, §8.1). Model IDs and prices come from remote config with
// DEFAULT_MODEL as fallback (§7.6).
import { db, getSetting, setSetting } from '../memory/db';
import { decryptText } from '../shared/crypto';
import { DEFAULT_MODEL, type LLMProviderId, type ModelConfig } from '../shared/types';
import { effectiveMode } from '../shared/build';
import { ensureAccessToken, workerUrl } from './entitlement';
import { PausedError } from './paused';
import { hostedProvider, openAiProvider, type Provider } from './router';

export type LlmMode = 'mock' | 'byok' | 'hosted';

export interface ResolvedLlm {
  provider: Provider;
  model: ModelConfig;
  mode: LlmMode;
}

export async function resolveLlm(): Promise<ResolvedLlm> {
  const mode: LlmMode = effectiveMode(await getSetting<string | null>('llm.mode', null));
  const model = await getSetting<ModelConfig>('model.config', DEFAULT_MODEL);

  // import.meta.env.DEV is false in production builds, so this branch and the
  // mock module it loads are not in the bundle at all.
  if (import.meta.env.DEV && mode === 'mock') {
    const { mockProvider } = await import('./providers/mock');
    return { provider: mockProvider(), model, mode };
  }

  if (mode === 'byok') {
    const rec = (await db.keys.toArray()).find((k) => k.provider === 'openai' || k.provider === 'gemini');
    const key = rec
      ? await decryptText(rec.ciphertext, rec.iv)
      // The .env testing key, dev builds only: a production bundle must never carry it.
      : import.meta.env.DEV ? (import.meta.env.WXT_OPENAI_API_KEY as string | undefined) : undefined;
    if (!key) throw new PausedError('key', 'no API key stored (add one in Settings › Keys)');
    return { provider: openAiProvider(key), model, mode };
  }

  return { provider: hostedProvider(await workerUrl(), ensureAccessToken), model, mode };
}

export async function setLlmMode(mode: LlmMode): Promise<void> {
  await setSetting('llm.mode', mode);
}

export type { LLMProviderId };
