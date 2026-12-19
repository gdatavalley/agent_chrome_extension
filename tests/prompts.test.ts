import { describe, it, expect } from 'vitest';
import { buildMessages, GENERAL_SYSTEM_PROMPT, SYSTEM_PROMPT, type PromptInput } from '../src/llm/prompts';
import { AgentActionSchema } from '../src/llm/schemas';

const base: PromptInput = {
  taskTitle: 'Download invoices',
  readOnly: true,
  origins: ['https://acme.com'],
  maxSteps: 50,
  history: [],
  failureRecord: '',
  menu: '1. button "Download"',
};

const text = (m: Record<string, unknown>) => String(m.content);

describe('buildMessages — automations (unchanged prefix keeps the cache warm)', () => {
  it('keeps the original system prompt and wording', () => {
    const msgs = buildMessages(base);
    expect(msgs[0]!.content).toBe(SYSTEM_PROMPT);
    expect(text(msgs[1]!)).toContain('Task: Download invoices');
    expect(text(msgs[1]!)).toContain('Stay on https://acme.com. Stop after 50 steps.');
    expect(SYSTEM_PROMPT).not.toContain('"ask"');
  });

  it('orders system → task → history → page, page last (§7.5)', () => {
    const msgs = buildMessages({ ...base, history: ['1. Clicked Download'] });
    expect(msgs.map((m) => m.role)).toEqual(['system', 'user', 'user', 'user']);
    expect(text(msgs[2]!)).toContain('1. Clicked Download');
    expect(text(msgs[3]!)).toContain('BEGIN PAGE CONTENT');
  });
});

describe('buildMessages — general conversations', () => {
  const general: PromptInput = {
    ...base,
    general: true,
    maxSteps: 0,
    taskTitle: 'Now check eBay',
    origins: ['https://facebook.com', 'https://ebay.com'],
    history: ['You: find listings', '1. Navigated https://facebook.com', 'Done: saved 2', 'You: Now check eBay'],
  };

  it('uses the conversation system prompt, which describes "ask"', () => {
    const msgs = buildMessages(general);
    expect(msgs[0]!.content).toBe(GENERAL_SYSTEM_PROMPT);
    expect(GENERAL_SYSTEM_PROMPT.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(GENERAL_SYSTEM_PROMPT).toContain('"action":"ask"');
  });

  it('names the latest instruction and every approved site, with no step limit', () => {
    const task = text(buildMessages(general)[1]!);
    expect(task).toContain('Latest instruction: Now check eBay');
    expect(task).toContain('You may use these sites: https://facebook.com, https://ebay.com.');
    expect(task).not.toContain('Stop after');
  });

  it('carries earlier instructions and their outcomes in the history', () => {
    const history = text(buildMessages(general)[2]!);
    expect(history).toContain('Conversation so far');
    expect(history).toContain('You: find listings');
    expect(history).toContain('Done: saved 2');
  });

  it('says when no site is approved yet', () => {
    expect(text(buildMessages({ ...general, origins: [] })[1]!)).toContain('none approved yet');
  });
});

describe('the ask action', () => {
  it('is accepted with or without options', () => {
    expect(AgentActionSchema.safeParse({ action: 'ask', question: 'Which vendor?' }).success).toBe(true);
    expect(AgentActionSchema.safeParse({ action: 'ask', question: 'Which?', options: ['A', 'B'] }).success).toBe(true);
  });

  it('needs a question and caps the options', () => {
    expect(AgentActionSchema.safeParse({ action: 'ask', question: '' }).success).toBe(false);
    expect(AgentActionSchema.safeParse({ action: 'ask', question: 'Which?', options: ['1', '2', '3', '4', '5', '6', '7'] }).success).toBe(false);
  });
});
