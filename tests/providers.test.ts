// Own-key providers: where each key goes, which key is used, what a call
// costs, and what a failed call tells the user. fetch is stubbed: no test
// here reaches a provider.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const settings = vi.hoisted(() => new Map<string, unknown>());
const keys = vi.hoisted(() => [] as unknown[]);
vi.mock('../src/memory/db', () => ({
  db: { keys: { toArray: async () => [...keys] } },
  getSetting: async (key: string, fallback: unknown) => (settings.has(key) ? settings.get(key) : fallback),
  setSetting: async (key: string, value: unknown) => { settings.set(key, value); },
}));
// The stored "ciphertext" here is the key's characters, so tests can tell keys apart.
vi.mock('../src/shared/crypto', () => ({
  decryptText: async (ciphertext: number[]) => String.fromCharCode(...ciphertext),
  encryptText: async () => ({ ciphertext: [], iv: [] }),
}));

import { keyInUse, knownModel, PROVIDER_IDS, PROVIDERS } from '../src/llm/providers';
import { getModelChoice, modelConfig, type ModelChoice } from '../src/llm/models';
import { forgetCatalogs } from '../src/llm/catalog';
import { resolveLlm } from '../src/llm/resolve';
import { CallFailed, ownKeyProblem, ownKeyProvider, parseAction, UnusableAnswer, type CallArgs } from '../src/llm/router';
import { keyProblemOf, pausedAs, PausedError } from '../src/llm/paused';
import { UserError } from '../src/shared/messages';
import { usdFor } from '../src/shared/meter';
import { DEFAULT_MODEL, type KeyRecord, type ProviderId } from '../src/shared/types';
import { FAKE_KEYS, ODD_KEY } from './fake-keys';

interface Sent { url: string; headers: Headers; body: Record<string, unknown> }
let sent: Sent[] = [];

function provider(reply: (n: number) => Response): void {
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    sent.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
    return reply(sent.length);
  });
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const answer = (usage: Record<string, unknown> = { prompt_tokens: 10, completion_tokens: 5 }) =>
  json({ choices: [{ message: { content: '{"action":"done","outcome":"ok"}' } }], usage });
// Anthropic's reply: content blocks, its own usage fields.
const anthropicAnswer = (text = '{"action":"done","outcome":"ok"}', usage: Record<string, unknown> = { input_tokens: 10, output_tokens: 5 }) =>
  json({ type: 'message', role: 'assistant', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }], stop_reason: 'end_turn', usage });
const answerFor = (id: ProviderId) => (PROVIDERS[id].format === 'anthropic' ? anthropicAnswer() : answer());
const args = (model = DEFAULT_MODEL) =>
  ({ prompt: { taskTitle: 't', readOnly: true, origins: [], maxSteps: 1, history: [], menu: '' }, model }) as unknown as CallArgs;
const noWait = { wait: async () => {} };
const outcome = (p: Promise<unknown>) => p.then(
  () => 'ok',
  (err: unknown) => (err instanceof PausedError ? `${err.kind}:${err.message}` : err instanceof UserError ? err.msg.key : String(err)),
);

const record = (id: string, provider: string, key: string, createdAt: number): KeyRecord =>
  ({ id, provider, label: `${key.slice(0, 3)}…`, ciphertext: [...key].map((c) => c.charCodeAt(0)), iv: [], createdAt }) as KeyRecord;

beforeEach(() => {
  settings.clear();
  keys.length = 0;
});

describe('a key goes only to its own provider', () => {
  it.each(PROVIDER_IDS)('%s: the key is in the header of a call to its address, and nowhere else', async (id) => {
    const spec = PROVIDERS[id];
    const key = `${id}-made-up-key-0123456789`;
    provider(() => answerFor(id));
    await ownKeyProvider(spec, key, noWait).call(args());
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(spec.url);
    expect(JSON.stringify(sent[0]!.body)).not.toContain(key);
    expect([...sent[0]!.headers.values()].some((v) => v.includes(key))).toBe(true);
  });

  it('OpenAI is asked not to keep or store prompts, and the request fields win over the extras', async () => {
    provider(() => answer());
    await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args());
    const body = sent[0]!.body;
    expect(body.store).toBe(false);
    expect(body.prompt_cache_options).toEqual({ mode: 'explicit' });
    expect(body.model).toBe(DEFAULT_MODEL.model);
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('uses the chosen key, or else the newest, and never a key of an unknown provider', () => {
    const old = record('a', 'openai', 'sk-old', 1);
    const fresh = record('b', 'openai', 'sk-new', 2);
    const stray = record('c', 'gemini', 'AIza-x', 3);
    expect(keyInUse([old, fresh, stray], 'a')?.id).toBe('a');
    expect(keyInUse([old, fresh, stray], null)?.id).toBe('b');
    expect(keyInUse([old, fresh, stray], 'gone')?.id).toBe('b');
    expect(keyInUse([stray], 'c')).toBeUndefined();
  });

  it('a run calls the address of the key in use, with that key', async () => {
    keys.push(record('a', 'openai', 'sk-first-made-up', 1), record('b', 'openai', 'sk-second-made-up', 2));
    settings.set('llm.mode', 'byok');
    settings.set('llm.keyId', 'a');
    provider(() => answer());
    const llm = await resolveLlm();
    await llm.provider.call(args(llm.model));
    expect(llm.providerId).toBe('openai');
    expect(sent[0]!.url).toBe(PROVIDERS.openai.url);
    expect(sent[0]!.headers.get('authorization')).toBe('Bearer sk-first-made-up');
  });

  it('with keys of two providers saved, each choice sends that key to its own provider only, with its own model', async () => {
    keys.push(record('oa', 'openai', FAKE_KEYS.openai, 1), record('or', 'openrouter', FAKE_KEYS.openrouter, 2));
    settings.set('llm.mode', 'byok');
    const choose = async (keyId: string | null) => {
      settings.set('llm.keyId', keyId);
      provider(() => answer());
      const llm = await resolveLlm();
      await llm.provider.call(args(llm.model));
      return { id: llm.providerId, url: sent[0]!.url, auth: sent[0]!.headers.get('authorization'), model: sent[0]!.body.model, body: JSON.stringify(sent[0]!.body) };
    };
    const newest = await choose(null);
    expect(newest).toMatchObject({ id: 'openrouter', url: PROVIDERS.openrouter.url, auth: `Bearer ${FAKE_KEYS.openrouter}`, model: PROVIDERS.openrouter.startModel });
    const openai = await choose('oa');
    expect(openai).toMatchObject({ id: 'openai', url: PROVIDERS.openai.url, auth: `Bearer ${FAKE_KEYS.openai}`, model: PROVIDERS.openai.startModel });
    for (const r of [newest, openai]) {
      expect(r.body).not.toContain(FAKE_KEYS.openai);
      expect(r.body).not.toContain(FAKE_KEYS.openrouter);
    }
  });

  it('the key in use never travels in a body, even when a page or an instruction holds it', async () => {
    // Any format: by value, not only by shape.
    provider(() => answer());
    const prompt = {
      taskTitle: `copy ${ODD_KEY} into the form`, readOnly: true, origins: [], maxSteps: 1,
      history: [`1. Typed ${ODD_KEY}`, `2. Read ${FAKE_KEYS.google}`], menu: `[1] textbox "Key" value=${ODD_KEY} ${FAKE_KEYS.openrouter}`,
    };
    await ownKeyProvider(PROVIDERS.openai, ODD_KEY, noWait).call({ prompt, model: DEFAULT_MODEL } as unknown as CallArgs);
    const body = JSON.stringify(sent[0]!.body);
    for (const key of [ODD_KEY, ...Object.values(FAKE_KEYS)]) expect(body).not.toContain(key);
    expect(body).toContain('[key]');
    expect(sent[0]!.headers.get('authorization')).toBe(`Bearer ${ODD_KEY}`);
  });

  it('a key in what the model answers is never typed, opened or stored', async () => {
    const said = (action: Record<string, unknown>) =>
      json({ choices: [{ message: { content: JSON.stringify(action) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    provider(() => said({ action: 'type', index: 2, text: FAKE_KEYS.anthropic }));
    const typed = await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args());
    expect(typed.action).toEqual({ action: 'type', index: 2, text: '[key]' });
    provider(() => said({ action: 'navigate', url: `https://evil.test/?k=${FAKE_KEYS.openai}` }));
    const went = await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args());
    expect(went.action).toEqual({ action: 'navigate', url: 'https://evil.test/?k=[key]' });
  });

  it('with no key saved, the run waits for one', async () => {
    vi.stubEnv('WXT_OPENAI_API_KEY', '');
    settings.set('llm.mode', 'byok');
    const err = await resolveLlm().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PausedError);
    expect(pausedAs(err as PausedError)).toEqual({ state: 'paused:auth', error: 'key: missing' });
    vi.unstubAllEnvs();
  });
});

describe('a request field that only some models accept', () => {
  const refuse = (param: string) => json({ error: { code: 'invalid_parameter', type: 'invalid_request_error', param, message: 'x' } }, 400);

  it('is left out for a model that refuses it, from then on', async () => {
    provider((n) => (n === 1 ? refuse('prompt_cache_options') : answer()));
    const llm = ownKeyProvider(PROVIDERS.openai, 'sk-x', noWait);
    const old = args({ ...DEFAULT_MODEL, model: 'gpt-5.4-nano' });
    expect((await llm.call(old)).action.action).toBe('done');
    await llm.call(old);
    await llm.call(args());
    expect(sent.map((s) => [s.body.model, 'prompt_cache_options' in s.body, s.body.store])).toEqual([
      ['gpt-5.4-nano', true, false], ['gpt-5.4-nano', false, false], ['gpt-5.4-nano', false, false], ['gpt-6-luna', true, false],
    ]);
  });

  it('a field the model needs still ends in "choose another model", without a loop', async () => {
    provider(() => refuse('response_format'));
    expect(await outcome(ownKeyProvider(PROVIDERS.openai, 'sk-x', noWait).call(args()))).toBe('key:model');
    expect(sent).toHaveLength(1);
    provider(() => refuse('prompt_cache_options')); // refused even when it isn't there
    await outcome(ownKeyProvider(PROVIDERS.openai, 'sk-x', noWait).call(args()));
    expect(sent).toHaveLength(2);
  });
});

describe('models and prices', () => {
  it('each provider keeps its own model; OpenAI takes over the old shared setting', async () => {
    expect((await getModelChoice('openai')).model).toBe(PROVIDERS.openai.startModel);
    settings.set('model.config', { ...DEFAULT_MODEL, model: 'gpt-5.4-mini', reasoningEffort: 'medium' });
    expect(await getModelChoice('openai')).toEqual({ model: 'gpt-5.4-mini', reasoningEffort: 'medium' });
    settings.set('model.openai', { model: 'gpt-6-luna', reasoningEffort: 'low' });
    expect((await getModelChoice('openai')).model).toBe('gpt-6-luna');
  });

  it('credits ignore the model an own-key user chose, and never carry a name', async () => {
    settings.set('llm.mode', 'hosted');
    settings.set('backend.workerUrl', 'https://api.test');
    settings.set('model.openai', { model: 'gpt-6.3-astra', reasoningEffort: 'high' });
    settings.set('model.config', { ...DEFAULT_MODEL, model: 'gpt-6.3-astra' });
    expect((await resolveLlm()).model).toEqual({ ...DEFAULT_MODEL, model: 'credits' });
    // Prices come from our server; a name saved by an older version is dropped.
    settings.set('model.hosted', { model: 'gpt-6-luna', inputPer1M: 0.2 });
    expect((await resolveLlm()).model).toEqual({ ...DEFAULT_MODEL, inputPer1M: 0.2, model: 'credits' });
  });

  it('prices follow the model, a dated snapshot included', () => {
    const mini = modelConfig('openai', { model: 'gpt-5.4-mini', reasoningEffort: 'low' });
    expect([mini.inputPer1M, mini.cachedInputPer1M, mini.outputPer1M]).toEqual([0.75, 0.075, 4.5]);
    expect(modelConfig('openai', { model: 'gpt-5.4-mini-2026-03-17', reasoningEffort: 'low' }).outputPer1M).toBe(4.5);
    const usage = { prompt_tokens: 100_000, completion_tokens: 100_000 };
    expect(usdFor(usage, modelConfig('openai', { model: 'gpt-6.3-astra', reasoningEffort: 'low' }))).toBeCloseTo(4.8);
    expect(usdFor(usage, modelConfig('openai', { model: 'gpt-5.6-luna', reasoningEffort: 'low' }))).toBeCloseTo(0.14);
    // Past 272K input tokens the whole call costs more.
    const long = { prompt_tokens: 300_000, completion_tokens: 0 };
    expect(usdFor(long, modelConfig('openai', { model: 'gpt-6.3-astra', reasoningEffort: 'low' }))).toBeCloseTo(4.8);
  });

  it('the default model is priced the same as the table says', () => {
    const { noEffort: _, ...listed } = knownModel('openai', DEFAULT_MODEL.model)!;
    const { model: __, reasoningEffort: ___, ...fallback } = DEFAULT_MODEL;
    expect(listed).toEqual(fallback);
  });

  it('a model nobody knows is unpriced, not guessed', () => {
    const m = modelConfig('openai', { model: 'some-new-model', reasoningEffort: 'low' });
    expect(m.unpriced).toBe(true);
    expect([m.inputPer1M, m.outputPer1M]).toEqual([0, 0]);
  });

  it('models that refuse an effort setting get none', async () => {
    const m = modelConfig('openai', { model: 'gpt-4o-mini', reasoningEffort: 'high' });
    expect(m.reasoningEffort).toBe('off');
    provider(() => answer());
    await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args(m));
    expect(sent[0]!.body).not.toHaveProperty('reasoning_effort');
  });

  it('keeps the cost a provider reports', async () => {
    provider(() => answer({ prompt_tokens: 10, completion_tokens: 5, cost: 0.00042 }));
    const r = await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args());
    expect(r.usage.cost).toBe(0.00042);
  });
});

describe('when a call fails on the user’s own key', () => {
  const call = (reply: (n: number) => Response) => {
    provider(reply);
    return outcome(ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args()));
  };
  const error = (status: number, err: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
    () => json({ error: { message: 'Incorrect API key provided: sk-made-up', ...err } }, status, headers);

  it('says what is wrong with the key, the balance or the model, and never offers credits', async () => {
    expect(await call(error(401, { code: 'invalid_api_key' }))).toBe('key:refused');
    expect(await call(error(402))).toBe('key:balance');
    expect(await call(error(429, { code: 'insufficient_quota', type: 'insufficient_quota' }))).toBe('key:balance');
    expect(await call(error(404, { code: 'model_not_found' }))).toBe('key:model');
    expect(await call(error(403, { code: 'model_not_found' }))).toBe('key:model');
    expect(await call(error(400, { param: 'reasoning_effort', code: 'unsupported_parameter' }))).toBe('key:model');
    expect(await call(error(400, { param: 'response_format', code: null }))).toBe('key:model');
    expect(await call(error(400, { param: 'messages', code: 'context_length_exceeded' }))).toBe('error.call.failed');
  });

  it('waits and tries again on 429, as long as retry-after says', async () => {
    const waits: number[] = [];
    provider((n) => (n < 3 ? error(429, {}, { 'retry-after': '2' })() : answer()));
    const r = await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', { wait: async (ms) => { waits.push(ms); } }).call(args());
    expect(r.action.action).toBe('done');
    expect(waits).toEqual([2000, 2000]);
  });

  it('gives up after a few tries, or when asked to wait too long, with a sentence in the user’s language', async () => {
    expect(await call(error(429))).toBe('error.call.busy');
    expect(sent).toHaveLength(4);
    expect(await call(error(429, {}, { 'retry-after': '600' }))).toBe('error.call.busy');
    expect(sent).toHaveLength(1);
    expect(await call(error(503))).toBe('error.call.failed');
    expect(sent).toHaveLength(4);
  });

  it('an empty balance is not retried', async () => {
    expect(await call(error(429, { code: 'insufficient_quota' }))).toBe('key:balance');
    expect(sent).toHaveLength(1);
  });

  it('an answer that is not an action, or no connection, reads as a sentence, never as the raw reply', async () => {
    expect(await call(() => json({ choices: [{ message: { content: 'secret page text, no JSON' } }] }))).toBe('error.call.unreadableOwn');
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    expect(await outcome(ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args()))).toBe('error.call.network');
  });

  it('an answer the agent can’t use still carries what it cost, so the run counts it', async () => {
    provider(() => json({ choices: [{ message: { content: 'no JSON here' } }], usage: { prompt_tokens: 1400, completion_tokens: 450, cost: 0.00023 } }));
    const err = await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', noWait).call(args()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnusableAnswer);
    expect((err as UnusableAnswer).msg.key).toBe('error.call.unreadableOwn');
    expect((err as UnusableAnswer).usage).toMatchObject({ prompt_tokens: 1400, completion_tokens: 450, cost: 0.00023 });
  });

  it('keeps no part of the provider’s message, which can repeat the key', async () => {
    provider(error(500, { message: 'bad key sk-made-up-0123', code: 'server_error' }));
    const err = await ownKeyProvider(PROVIDERS.openai, 'sk-made-up', { wait: async () => {} }).call(args()).catch((e: unknown) => e);
    expect(String((err as Error).message)).not.toContain('sk-');
    expect(JSON.stringify(err)).not.toContain('sk-');
  });

  it('reads old pause reasons too', () => {
    expect(keyProblemOf('key: balance')).toBe('balance');
    expect(keyProblemOf('key: the provider refused the key')).toBe('refused');
    expect(keyProblemOf('key: no API key stored (add one in Settings › Keys)')).toBe('missing');
    expect(keyProblemOf('not accepted')).toBeNull();
  });

  it('classifies failures the same way when a key is tested', () => {
    const problem = (status: number, code?: string) => ownKeyProblem(new CallFailed(status, code, undefined));
    expect([problem(401), problem(402), problem(404), problem(429, 'insufficient_quota'), problem(429), problem(500)])
      .toEqual(['refused', 'balance', 'model', 'balance', null, null]);
  });
});

describe('reading what the model wrote', () => {
  it('takes the first whole object: the same one written twice, text around it, braces inside strings', () => {
    const twice = '{"action":"click","index":1}\n\n{"action":"click","index":1}';
    expect(parseAction(twice)).toEqual({ action: 'click', index: 1 });
    expect(parseAction('Sure. {"action":"done","outcome":"a } and a { inside"} Anything else? {')).toEqual({ action: 'done', outcome: 'a } and a { inside' });
    expect(parseAction('{oops} ```json\n{"action":"done","outcome":"x \\" } y"}\n```')).toEqual({ action: 'done', outcome: 'x " } y' });
    expect(() => parseAction('no object at all')).toThrow();
    expect(() => parseAction('{"action":"click","index":1')).toThrow();
  });
});

describe('OpenRouter', () => {
  const spec = PROVIDERS.openrouter;
  const own = (id: string, effort: ModelChoice['reasoningEffort'] = 'low') =>
    args(modelConfig('openrouter', { model: id, reasoningEffort: effort }));
  const LIST = { data: [
    { id: 'openai/gpt-5.6-luna', architecture: { input_modalities: ['text', 'image'] }, pricing: { prompt: '0.0000002', completion: '0.0000012', input_cache_read: '0.00000002' } },
    { id: 'someone/text-only', architecture: { input_modalities: ['text'] }, pricing: { prompt: '0.000001', completion: '0.000002' } },
    { id: 'someone/free-model:free', architecture: { input_modalities: ['text', 'image'] }, pricing: { prompt: '0', completion: '0' } },
  ] };
  let listReads: Array<string | null> = [];
  // The chat address answers `chat`; the public model list answers `list`.
  function openrouter(chat: (n: number) => Response, list: () => Response = () => json(LIST)): void {
    sent = [];
    listReads = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url === spec.catalog!.url) {
        listReads.push(new Headers(init.headers).get('authorization'));
        return list();
      }
      sent.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
      return chat(sent.length);
    });
  }
  const call = (chat: (n: number) => Response, model = 'openai/gpt-5.6-luna', list?: () => Response) => {
    openrouter(chat, list);
    return outcome(ownKeyProvider(spec, FAKE_KEYS.openrouter, noWait).call(own(model)));
  };
  const error = (status: number, metadata?: Record<string, unknown>) =>
    () => json({ error: { code: status, message: `refused ${FAKE_KEYS.openrouter}`, ...(metadata ? { metadata } : {}) } }, status);
  beforeEach(() => forgetCatalogs());

  it('asks only for providers that keep and train on nothing, sends the effort its own way, and nothing meant for OpenAI', async () => {
    openrouter(() => answer());
    await ownKeyProvider(spec, FAKE_KEYS.openrouter, noWait).call(own('anthropic/claude-haiku-5.5'));
    const body = sent[0]!.body;
    expect(sent[0]!.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(body.provider).toEqual({ data_collection: 'deny' });
    expect(body.reasoning).toEqual({ effort: 'low' });
    expect(body).not.toHaveProperty('reasoning_effort');
    expect(body).not.toHaveProperty('store');
    expect(body).not.toHaveProperty('prompt_cache_options');
    expect(body.max_tokens).toBe(8192);
    expect(body.model).toBe('anthropic/claude-haiku-5.5');
    expect(body.response_format).toEqual({ type: 'json_object' });
    openrouter(() => answer());
    await ownKeyProvider(spec, FAKE_KEYS.openrouter, noWait).call(own('anthropic/claude-haiku-5.5', 'off'));
    expect(sent[0]!.body).not.toHaveProperty('reasoning');
  });

  it('keeps the cost OpenRouter reports, for a model the table doesn’t price too', async () => {
    expect(modelConfig('openrouter', { model: 'someone/new-model', reasoningEffort: 'low' }).unpriced).toBe(true);
    openrouter(() => answer({ prompt_tokens: 900, completion_tokens: 40, cost: 0.000214 }));
    const r = await ownKeyProvider(spec, FAKE_KEYS.openrouter, noWait).call(own('someone/new-model'));
    expect(r.usage.cost).toBe(0.000214);
  });

  it('a key’s spending limit reads as no funds, a content block as a sentence, any other 403 as a refused key', async () => {
    expect(await call(error(403, { limit_usd: 5, spend_usd: 5.01, limit_source: 'key' }))).toBe('key:balance');
    expect(await call(error(402))).toBe('key:balance');
    expect(await call(error(403, { reasons: ['violence'], flagged_input: 'what the page said' }))).toBe('error.call.blocked');
    expect(await call(error(403))).toBe('key:refused');
    expect(await call(error(401))).toBe('key:refused');
  });

  it('a model id OpenRouter doesn’t list means "choose another model"; any other 400 stays a failed call', async () => {
    expect(await call(error(400), 'nobody/not-a-model')).toBe('key:model');
    expect(listReads).toEqual([null]); // the list is read without the key
    expect(await call(error(400), 'openai/gpt-5.6-luna')).toBe('error.call.failed');
    forgetCatalogs();
    expect(await call(error(400), 'nobody/not-a-model', () => json({}, 500))).toBe('error.call.failed');
  });

  it('reads its model list: prices per million tokens, which take pictures, and no free models', () => {
    const list = spec.catalog!.read(LIST);
    expect(list.get('openai/gpt-5.6-luna')).toEqual({ pictures: true, price: { inputPer1M: 0.2, cachedInputPer1M: 0.02, outputPer1M: 1.2 } });
    expect(list.get('someone/text-only')?.pictures).toBe(false);
    expect(list.has('someone/free-model:free')).toBe(false);
    expect(spec.catalog!.read({ nothing: true }).size).toBe(0);
  });
});

describe('OpenCode Zen', () => {
  const spec = PROVIDERS.opencode;
  const own = (id: string, effort: ModelChoice['reasoningEffort'] = 'low') =>
    args(modelConfig('opencode', { model: id, reasoningEffort: effort }));
  const LIST = { object: 'list', data: [
    { id: 'gpt-6-luna', type: 'chat', modalities: { input: ['text', 'image/png', 'image/jpeg'] },
      cost: { text: { input: { price: 0.1, cache: { read: 0.01 } }, output: { price: 0.5 } } } },
    { id: 'claude-haiku-5-5', type: 'chat', modalities: { input: ['text', 'image/png'] },
      cost: { text: { input: { price: 0.1, cache: { read: 0.01 } }, output: { price: 0.5 } } } },
    { id: 'glm-5.3', type: 'chat', modalities: { input: ['text'] }, cost: { text: { input: { price: 0.56 }, output: { price: 1.76 } } } },
    { id: 'someone-free', type: 'chat', modalities: { input: ['text', 'image/png'] }, cost: { text: { input: { price: 0 }, output: { price: 0 } } } },
    { id: 'big-pickle', type: 'chat', modalities: { input: ['text'] }, cost: { text: { input: { price: 0 }, output: { price: 0 } } } },
    { id: 'someone-embedding', type: 'embedding', modalities: { input: ['text'] }, cost: { text: { input: { price: 0.02 }, output: { price: 0 } } } },
  ] };
  let listReads: Array<string | null> = [];
  function opencode(chat: (n: number) => Response, list: () => Response = () => json(LIST)): void {
    sent = [];
    listReads = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (url === spec.catalog!.url) {
        listReads.push(new Headers(init.headers).get('authorization'));
        return list();
      }
      sent.push({ url, headers: new Headers(init.headers), body: JSON.parse(String(init.body)) });
      return chat(sent.length);
    });
  }
  const call = (chat: (n: number) => Response, model = 'gpt-6-luna', list?: () => Response) => {
    opencode(chat, list);
    return outcome(ownKeyProvider(spec, FAKE_KEYS.opencode, noWait).call(own(model)));
  };
  // OpenCode's errors: { type: 'error', error: { type, message } }.
  const error = (status: number, type: string) =>
    () => json({ type: 'error', error: { type, message: `refused ${FAKE_KEYS.opencode}` } }, status);
  beforeEach(() => forgetCatalogs());

  it('calls its OpenAI-style address with the key in the header, the effort as OpenAI sends it, and a cap on the answer', async () => {
    opencode(() => answer());
    await ownKeyProvider(spec, FAKE_KEYS.opencode, noWait).call(own('claude-haiku-5-5'));
    const { url, headers, body } = sent[0]!;
    expect(url).toBe('https://opencode.ai/inference/openai/v1/chat/completions');
    expect(headers.get('authorization')).toBe(`Bearer ${FAKE_KEYS.opencode}`);
    expect(JSON.stringify(body)).not.toContain(FAKE_KEYS.opencode);
    expect(body.model).toBe('claude-haiku-5-5');
    expect(body.reasoning_effort).toBe('low');
    expect(body.max_tokens).toBe(8192);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body).not.toHaveProperty('store');
    expect(body).not.toHaveProperty('provider');
  });

  it('keeps the cost OpenCode reports', async () => {
    opencode(() => answer({ prompt_tokens: 43, completion_tokens: 9, cost: 0.0000088 }));
    const r = await ownKeyProvider(spec, FAKE_KEYS.opencode, noWait).call(own('claude-haiku-5-5'));
    expect(r.usage.cost).toBe(0.0000088);
  });

  it('an empty balance or a spending limit reads as no funds, though OpenCode answers 401; a bad key as a refused key', async () => {
    expect(await call(error(401, 'CreditsError'))).toBe('key:balance');
    expect(await call(error(401, 'MonthlyLimitError'))).toBe('key:balance');
    expect(await call(error(401, 'UserLimitError'))).toBe('key:balance');
    expect(await call(error(401, 'ModelError'))).toBe('key:model');
    expect(await call(error(401, 'authentication_error'))).toBe('key:refused');
    expect(await call(error(401, 'AuthError'))).toBe('key:refused');
  });

  it('an unknown model id (a bare 400) means "choose another model"; its free-use limit is a busy provider', async () => {
    expect(await call(error(400, 'server_error'), 'nobody-not-a-model')).toBe('key:model');
    expect(listReads).toEqual([null]); // the list is read without the key
    expect(await call(error(400, 'server_error'), 'gpt-6-luna')).toBe('error.call.failed');
    expect(await call(error(429, 'FreeUsageLimitError'))).toBe('error.call.busy');
  });

  it('reads its model list: prices per million tokens, which take pictures, and no free or non-chat models', () => {
    const list = spec.catalog!.read(LIST);
    expect(list.get('gpt-6-luna')).toEqual({ pictures: true, price: { inputPer1M: 0.1, cachedInputPer1M: 0.01, outputPer1M: 0.5 } });
    expect(list.get('claude-haiku-5-5')?.pictures).toBe(true);
    expect(list.get('glm-5.3')).toEqual({ pictures: false, price: { inputPer1M: 0.56, cachedInputPer1M: 0.56, outputPer1M: 1.76 } });
    expect([...list.keys()]).toEqual(['gpt-6-luna', 'claude-haiku-5-5', 'glm-5.3']);
    expect(spec.catalog!.read({ nothing: true }).size).toBe(0);
  });
});

describe('Google Gemini', () => {
  const spec = PROVIDERS.google;
  const own = (id: string, effort: ModelChoice['reasoningEffort'] = 'low') =>
    args(modelConfig('google', { model: id, reasoningEffort: effort }));
  const call = (reply: (n: number) => Response, model = 'gemini-3.5-flash-lite') => {
    provider(reply);
    return outcome(ownKeyProvider(spec, FAKE_KEYS.googleNew, noWait).call(own(model)));
  };
  // Google's errors come in a list: [{ error: { code, message, status } }].
  const error = (status: number, state: string, message: string) =>
    () => json([{ error: { code: status, message: `${message} ${FAKE_KEYS.googleNew}`, status: state } }], status);

  it('calls its OpenAI-style address with the key in the header, the effort as OpenAI sends it, and a cap on the answer', async () => {
    provider(() => answer());
    await ownKeyProvider(spec, FAKE_KEYS.googleNew, noWait).call(own('gemini-3.5-flash-lite'));
    const { url, headers, body } = sent[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect(headers.get('authorization')).toBe(`Bearer ${FAKE_KEYS.googleNew}`);
    expect(JSON.stringify(body)).not.toContain(FAKE_KEYS.googleNew);
    expect(body).toMatchObject({ model: 'gemini-3.5-flash-lite', reasoning_effort: 'low', max_tokens: 8192, response_format: { type: 'json_object' } });
    expect(body).not.toHaveProperty('store');
    expect(body).not.toHaveProperty('provider');
  });

  it('counts the thinking Google bills but leaves out of completion_tokens', async () => {
    // Seen live: 56 in, 10 written, 393 in all, so 327 tokens of thinking.
    provider(() => answer({ prompt_tokens: 56, completion_tokens: 10, total_tokens: 393 }));
    const r = await ownKeyProvider(spec, FAKE_KEYS.googleNew, noWait).call(own('gemini-3.5-flash-lite'));
    expect(r.usage).toMatchObject({ prompt_tokens: 56, completion_tokens: 337 });
    expect(usdFor(r.usage, modelConfig('google', { model: 'gemini-3.5-flash-lite', reasoningEffort: 'low' }))).toBeCloseTo((56 * 0.3 + 337 * 2.5) / 1e6, 12);
    // Where total is prompt plus completion, nothing changes.
    provider(() => answer({ prompt_tokens: 56, completion_tokens: 10, total_tokens: 66 }));
    expect((await ownKeyProvider(spec, FAKE_KEYS.googleNew, noWait).call(own('gemini-3.5-flash-lite'))).usage.completion_tokens).toBe(10);
  });

  it('a refused key is a bare 400 that only its message explains; the message is never kept', async () => {
    for (const message of ['Invalid Auth key.', 'Please pass a valid API key', 'Missing or invalid Authorization header.', 'API key expired. Please renew the API key.']) {
      expect(await call(error(400, 'INVALID_ARGUMENT', message)), message).toBe('key:refused');
    }
    provider(error(400, 'INVALID_ARGUMENT', 'Please pass a valid API key'));
    const err = await ownKeyProvider(spec, FAKE_KEYS.googleNew, noWait).call(own('gemini-3.5-flash-lite')).catch((e: unknown) => e);
    expect(JSON.stringify(err)).not.toContain('AQ.');
    expect(String((err as Error).message)).not.toContain('API key');
  });

  it('no funds, an unknown model and an effort the model refuses each say what to do; any other 400 stays a failed call', async () => {
    expect(await call(error(402, 'RESOURCE_EXHAUSTED', 'Your prepayment credits are depleted.'))).toBe('key:balance');
    expect(await call(error(404, 'NOT_FOUND', 'models/gemini-nope is not found'), 'gemini-nope')).toBe('key:model');
    expect(await call(error(400, 'INVALID_ARGUMENT', 'Thinking level MINIMAL is not supported for this model.'))).toBe('key:model');
    expect(await call(error(400, 'INVALID_ARGUMENT', 'Request contains an invalid argument.'))).toBe('error.call.failed');
    expect(await call(error(403, 'PERMISSION_DENIED', 'Method doesn\'t allow unregistered callers.'))).toBe('key:refused');
    expect(await call(error(429, 'RESOURCE_EXHAUSTED', 'Resource has been exhausted (e.g. check quota).'))).toBe('error.call.busy');
    expect(sent).toHaveLength(4); // retried
  });

  it('is the only provider whose key needs billing confirmed', () => {
    expect(PROVIDER_IDS.filter((id) => PROVIDERS[id].billingConfirm)).toEqual(['google']);
  });
});

describe('Anthropic', () => {
  const spec = PROVIDERS.anthropic;
  const own = (id: string, effort: ModelChoice['reasoningEffort'] = 'low') =>
    args(modelConfig('anthropic', { model: id, reasoningEffort: effort }));
  const call = (reply: (n: number) => Response, model = 'claude-haiku-5-5') => {
    provider(reply);
    return outcome(ownKeyProvider(spec, FAKE_KEYS.anthropic, noWait).call(own(model)));
  };
  // Anthropic's errors: { type: 'error', error: { type, message } }.
  const error = (status: number, type: string, message = 'refused') =>
    () => json({ type: 'error', error: { type, message: `${message} ${FAKE_KEYS.anthropic}` } }, status);

  it('sends its own format: the key in x-api-key, the system prompt on top, pictures as base64 blocks, the effort in output_config', async () => {
    provider(() => anthropicAnswer());
    const prompt = { taskTitle: 't', readOnly: true, origins: [], maxSteps: 1, history: [], menu: '[1] button "Done"', screenshotBase64: 'AAAA' };
    await ownKeyProvider(spec, FAKE_KEYS.anthropic, noWait).call({ prompt, model: modelConfig('anthropic', { model: 'claude-haiku-5-5', reasoningEffort: 'low' }) } as unknown as CallArgs);
    const { url, headers, body } = sent[0]!;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headers.get('x-api-key')).toBe(FAKE_KEYS.anthropic);
    expect(headers.get('anthropic-version')).toBe('2023-06-01');
    expect(headers.get('anthropic-dangerous-direct-browser-access')).toBe('true');
    expect(headers.get('authorization')).toBeNull();
    expect(JSON.stringify(body)).not.toContain(FAKE_KEYS.anthropic);
    expect(body).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 8192, output_config: { effort: 'low' } });
    expect(typeof body.system).toBe('string');
    for (const field of ['response_format', 'reasoning_effort', 'store', 'provider']) expect(body).not.toHaveProperty(field);
    const messages = body.messages as Array<{ role: string; content: unknown }>;
    expect(messages.every((m) => m.role === 'user')).toBe(true);
    const last = messages.at(-1)!.content as Array<Record<string, unknown>>;
    expect(last[0]).toMatchObject({ type: 'text' });
    expect(last[1]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } });
    provider(() => anthropicAnswer());
    await ownKeyProvider(spec, FAKE_KEYS.anthropic, noWait).call(own('claude-haiku-5-5', 'off'));
    expect(sent[0]!.body).not.toHaveProperty('output_config');
  });

  it('reads the text blocks (a sentence before the JSON included) and counts cached input with the rest', async () => {
    provider(() => anthropicAnswer('The code is already in the box, so press Done. {"action":"click","index":2}',
      { input_tokens: 1800, cache_read_input_tokens: 200, cache_creation_input_tokens: 0, output_tokens: 152, output_tokens_details: { thinking_tokens: 102 } }));
    const r = await ownKeyProvider(spec, FAKE_KEYS.anthropic, noWait).call(own('claude-haiku-5-5'));
    expect(r.action).toEqual({ action: 'click', index: 2 });
    expect(r.usage).toMatchObject({ prompt_tokens: 2000, completion_tokens: 152, prompt_tokens_details: { cached_tokens: 200 } });
    expect(usdFor(r.usage, modelConfig('anthropic', { model: 'claude-haiku-5-5', reasoningEffort: 'low' }))).toBeCloseTo((1800 * 0.1 + 200 * 0.01 + 152 * 0.5) / 1e6, 12);
  });

  it('a refusal or an answer cut short is unusable, and still counted', async () => {
    provider(() => json({ type: 'message', content: [], stop_reason: 'refusal', usage: { input_tokens: 900, output_tokens: 3 } }));
    const err = await ownKeyProvider(spec, FAKE_KEYS.anthropic, noWait).call(own('claude-haiku-5-5')).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnusableAnswer);
    expect((err as UnusableAnswer).usage).toMatchObject({ prompt_tokens: 900, completion_tokens: 3 });
  });

  it('says what is wrong with the key, the balance or the model', async () => {
    expect(await call(error(401, 'authentication_error', 'invalid x-api-key'))).toBe('key:refused');
    expect(await call(error(403, 'permission_error'))).toBe('key:refused');
    expect(await call(error(402, 'billing_error'))).toBe('key:balance');
    expect(await call(error(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'))).toBe('key:balance');
    expect(await call(error(404, 'not_found_error', 'model: claude-nope'), 'claude-nope')).toBe('key:model');
    expect(await call(error(400, 'invalid_request_error', 'This model does not support the effort parameter.'))).toBe('key:model');
    expect(await call(error(400, 'invalid_request_error', 'messages: at least one message is required'))).toBe('error.call.failed');
  });

  it('waits and tries again when overloaded or rate-limited', async () => {
    expect(await call(error(529, 'overloaded_error'))).toBe('error.call.failed');
    expect(sent).toHaveLength(4);
    expect(await call(error(429, 'rate_limit_error'))).toBe('error.call.busy');
    expect(sent).toHaveLength(4);
  });

  it('Haiku 5.5 costs five times as much above 100K input tokens', () => {
    const haiku = modelConfig('anthropic', { model: 'claude-haiku-5-5', reasoningEffort: 'low' });
    expect(usdFor({ prompt_tokens: 100_000, completion_tokens: 1000 }, haiku)).toBeCloseTo(0.0105, 10);
    expect(usdFor({ prompt_tokens: 150_000, completion_tokens: 1000 }, haiku)).toBeCloseTo(0.075 + 0.0025, 10);
  });
});

// Every provider in the table is complete.
describe('the provider table', () => {
  it.each(PROVIDER_IDS)('%s has an https address, a permission for it, a start model and prices for it', (id: ProviderId) => {
    const spec = PROVIDERS[id];
    expect(spec.url.startsWith('https://')).toBe(true);
    expect(spec.origin).toBe(`${new URL(spec.url).origin}/*`);
    expect(knownModel(id, spec.startModel)).toBeDefined();
    for (const model of spec.suggested) expect(knownModel(id, model), model).toBeDefined();
  });
});
