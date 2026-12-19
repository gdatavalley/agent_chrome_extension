// Deterministic stand-in for the model, used by the E2E harness and dev runs
// when no API key is configured (setting llm.mode = 'mock'). It exercises the
// full protocol — zod-validated actions, usage objects, credits — so the
// loop, guardrails, gates and metering are all tested against the real code
// paths. Task title prefixes script the interesting paths:
//   "[stuck] ..."  → hands off at tier 5 on step 2
//   "[gate] ..."   → clicks an element matching /approve/i (triggers a gate)
//   "[type] ..."   → attempts to type (read-only block path)
//   "[offsite] ..." → first navigates off the automation's sites (allowlist block)
// General conversations (prompt.general) follow generalPlan below.
// Anything else runs the default plan: dismiss overlays, click something
// matching the task words, paginate once, done.
import type { Provider, CallArgs } from '../router';
import type { ModelResult } from '../schemas';
import type { AgentAction } from '../schemas';

const USAGE = { prompt_tokens: 9000, completion_tokens: 60 };

function findIndex(menu: string, re: RegExp): number | null {
  for (const line of menu.split('\n')) {
    const m = line.match(/^(\d+)\.\s+\w+\s+"(.*)"$/);
    const idx = m?.[1];
    const name = m?.[2];
    if (idx && name != null && re.test(name)) return Number(idx);
  }
  return null;
}

export function mockProvider(): Provider {
  // Per-task call counter (each loop iteration builds a fresh prompt object,
  // so keying by object identity would never increment).
  const calls = new Map<string, number>();

  return {
    id: 'mock',
    call: async (args: CallArgs): Promise<ModelResult> => {
      const n = (calls.get(args.prompt.taskTitle) ?? 0) + 1;
      calls.set(args.prompt.taskTitle, n);

      const { menu, taskTitle, history } = args.prompt;
      let action: AgentAction;

      if (args.prompt.general) {
        action = generalPlan(menu, taskTitle, history);
      } else if (taskTitle.startsWith('[stuck]')) {
        action = n < 2
          ? { action: 'click', index: findIndex(menu, /dismiss/i) ?? 1 }
          : {
              action: 'stuck',
              reason: "Couldn't find the export button",
              tried: ['Looked for a button named "Export" or "Download"', 'Waited and retried twice'],
              help: 'Show me where to click, or describe it differently.',
            };
      } else if (taskTitle.startsWith('[escalate]')) {
        // First answer is a bad index — forces a miss, the tier-3 escalation,
        // and the screenshot path. Then behave normally.
        action = n === 1 ? { action: 'click', index: 999 } : defaultPlan(menu, taskTitle, history.length);
      } else if (taskTitle.startsWith('[gate]')) {
        const idx = findIndex(menu, /delete/i);
        action = n < 2 && idx != null
          ? { action: 'click', index: idx }
          : { action: 'done', outcome: 'Old invoices deleted' };
      } else if (taskTitle.startsWith('[offsite]')) {
        // First answer leaves the automation's sites — the loop must refuse
        // it in code. Then behave normally.
        action = n === 1 ? { action: 'navigate', url: 'https://example.com/' } : defaultPlan(menu, taskTitle, history.length);
      } else if (taskTitle.startsWith('[type]')) {
        const idx = findIndex(menu, /search|vendor/i);
        action = idx != null
          ? { action: 'type', index: idx, text: 'Northgate' }
          : { action: 'done', outcome: 'no input found' };
      } else {
        action = defaultPlan(menu, taskTitle, history.length);
      }

      return { action, usage: { ...USAGE } };
    },
  };
}

// General conversations. The latest instruction drives it; the history since
// that instruction says how far along it is.
//   "[ask] ..."     asks one question with two options, then waits
//   "[offsite] ..." navigates to a site that isn't approved (Blocked path)
//   anything else   opens the first URL in the instruction if the tab is
//                   blank, then runs the default plan
function generalPlan(menu: string, instruction: string, history: string[]): AgentAction {
  const lastYou = history.map((h) => h.startsWith('You: ')).lastIndexOf(true);
  const since = history.slice(lastYou + 1);
  const actions = since.filter((h) => /^\d+\. /.test(h));
  const navigated = since.filter((h) => /^\d+\. Navigated /.test(h)).length;

  if (instruction.startsWith('[ask]')) {
    return {
      action: 'ask',
      question: 'Two vendors match. Which one should it use?',
      options: ['Northgate', 'Brightline'],
    };
  }
  if (instruction.startsWith('[offsite]') && actions.length === 0) {
    return { action: 'navigate', url: 'https://example.com/' };
  }

  const blank = !menu.split('\n').some((line) => /^\d+\.\s/.test(line));
  const url = instruction.match(/https?:\/\/[^\s"')]+/)?.[0];
  if (blank && url && navigated === 0) return { action: 'navigate', url };
  if (blank) return { action: 'done', outcome: 'Nothing to do on a blank page' };
  // A follow-up with no site of its own (an answer, a refinement) is taken
  // as said — the page has already been worked through.
  const followUp = history.slice(0, lastYou).some((h) => h.startsWith('You: '));
  if (followUp && !url) return { action: 'done', outcome: `Noted: ${instruction}` };
  // Count every line since the instruction, misses included — the same
  // progress measure the automation plan gets from history.length.
  return defaultPlan(menu, instruction, since.length - navigated);
}

function defaultPlan(menu: string, taskTitle: string, step: number): AgentAction {
  const dismiss = findIndex(menu, /dismiss/i);
  if (dismiss != null && step === 0) return { action: 'click', index: dismiss };

  // Match meaningful task words (≥4 chars) against menu entries.
  const words = taskTitle.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4);
  for (const word of words) {
    const idx = findIndex(menu, new RegExp(word, 'i'));
    if (idx != null && step <= 1) return { action: 'click', index: idx };
  }

  const next = findIndex(menu, /next page/i);
  if (next != null && step <= 2) return { action: 'click', index: next };

  return {
    action: 'done',
    outcome: '8 invoices downloaded and renamed by vendor',
    files: ['northgate-2026-07.pdf', 'brightline-2026-07.pdf'],
  };
}
