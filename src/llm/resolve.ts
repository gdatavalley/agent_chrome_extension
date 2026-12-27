// LLM provider resolution, shared by the offscreen loop host.
// Mode lives in settings: 'mock' (dev builds only; production builds leave the
// mock out entirely), 'byok' (direct to provider, §8.1), 'hosted' (via our
// server, §8.1).
import { db, getSetting, setSetting } from '../memory/db';
import { decryptText } from '../shared/crypto';
import { DEFAULT_MODEL, type ModelConfig, type ProviderId } from '../shared/types';
import { effectiveMode } from '../shared/build';
import { ensureAccessToken, workerUrl } from './entitlement';
import { creditsModel, ownKeyModel } from './models';
import { keyPaused } from './paused';
import { keyInUse, PROVIDERS } from './providers';
import { hostedProvider, ownKeyProvider, type Provider } from './router';

export type LlmMode = 'mock' | 'byok' | 'hosted';

export interface ResolvedLlm {
  provider: Provider;
  model: ModelConfig;
  mode: LlmMode;
  providerId?: ProviderId; // own key: whose key this is
}

export async function resolveLlm(): Promise<ResolvedLlm> {
  const mode: LlmMode = effectiveMode(await getSetting<string | null>('llm.mode', null));

  // import.meta.env.DEV is false in production builds, so this branch and the
  // mock module it loads are not in the bundle at all.
  if (import.meta.env.DEV && mode === 'mock') {
    const { mockProvider } = await import('./providers/mock');
    return { provider: mockProvider(), model: DEFAULT_MODEL, mode };
  }

  if (mode === 'byok') {
    // Key, provider and address come from one record: a key is never sent to
    // another provider (PROJECT.md › Adding an own-key provider).
    const rec = keyInUse(await db.keys.toArray(), await getSetting<string | null>('llm.keyId', null));
    if (rec) {
      const spec = PROVIDERS[rec.provider];
      const key = await decryptText(rec.ciphertext, rec.iv);
      return { provider: ownKeyProvider(spec, key), model: await ownKeyModel(spec.id), mode, providerId: spec.id };
    }
    // The .env testing key: only the dev build of the paid E2E `real`
    // scenario has it (wxt.config.ts); a production bundle never does.
    if (import.meta.env.DEV) {
      const devKey = import.meta.env.WXT_OPENAI_API_KEY as string | undefined;
      if (devKey) {
        return { provider: ownKeyProvider(PROVIDERS.openai, devKey), model: await ownKeyModel('openai'), mode, providerId: 'openai' };
      }
    }
    throw keyPaused('missing');
  }

  return { provider: hostedProvider(await workerUrl(), ensureAccessToken), model: await creditsModel(), mode };
}

export async function setLlmMode(mode: LlmMode): Promise<void> {
  await setSetting('llm.mode', mode);
}

// The key the agent uses from now on.
export async function chooseKey(keyId: string): Promise<void> {
  await setSetting('llm.keyId', keyId);
}
