// The model the agent uses on the user's own key: one choice per provider,
// priced from the provider table. On credits our server picks the model,
// whatever is chosen or sent from here.
import { getSetting, setSetting } from '../memory/db';
import { DEFAULT_MODEL, type ModelConfig, type ProviderId } from '../shared/types';
import { knownModel, PROVIDERS } from './providers';

export interface ModelChoice {
  model: string;
  reasoningEffort: ModelConfig['reasoningEffort'];
}

const choiceKey = (provider: ProviderId) => `model.${provider}`;

export async function getModelChoice(provider: ProviderId): Promise<ModelChoice> {
  const saved = await getSetting<ModelChoice | null>(choiceKey(provider), null);
  if (saved?.model) return saved;
  // Before each provider had its own, one setting held OpenAI's model, and it
  // priced credits runs too.
  if (provider === 'openai') {
    const legacy = await getSetting<ModelConfig | null>('model.config', null);
    if (legacy?.model) return { model: legacy.model, reasoningEffort: legacy.reasoningEffort ?? 'low' };
  }
  return { model: PROVIDERS[provider].startModel, reasoningEffort: 'low' };
}

export async function setModelChoice(provider: ProviderId, choice: ModelChoice): Promise<void> {
  await setSetting(choiceKey(provider), { model: choice.model, reasoningEffort: choice.reasoningEffort });
}

// The choice with its prices. A model the table doesn't know is unpriced:
// its runs show tokens and no dollar amount, never a guess.
export function modelConfig(provider: ProviderId, choice: ModelChoice): ModelConfig {
  const model = choice.model.trim();
  const known = knownModel(provider, model);
  if (!known) {
    return { model, reasoningEffort: choice.reasoningEffort, inputPer1M: 0, cachedInputPer1M: 0, outputPer1M: 0, unpriced: true };
  }
  const { noEffort, ...prices } = known;
  return { ...prices, model, reasoningEffort: noEffort ? 'off' : choice.reasoningEffort };
}

export async function ownKeyModel(provider: ProviderId): Promise<ModelConfig> {
  return modelConfig(provider, await getModelChoice(provider));
}

// Credits: what the run is priced at here. The server charges with its own
// copy of the same prices, and doesn't say which model it runs, so a run on
// credits records and sends this word in its place (PROJECT.md rule 13).
export const CREDITS_MODEL = 'credits';

export async function creditsModel(): Promise<ModelConfig> {
  const prices = await getSetting<Partial<ModelConfig>>('model.hosted', {});
  return { ...DEFAULT_MODEL, ...prices, model: CREDITS_MODEL };
}
