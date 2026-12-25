// Runs the page script (page-script.js) in the run's tab.
//
// It runs in an isolated world: same DOM, separate JavaScript, so the page
// can't see it, redefine what it calls, or read what it returns. Everything
// goes over the existing cdp:exec proxy, so Collect data needs no content
// scripts and no extra permission.
import PAGE_SCRIPT from './page-script.js?raw';
import { cdpExec } from '../agent/cdp';
import type { DetectResult, Recipe } from '../shared/types';

export interface ExtractResult {
  url: string;
  total: number; // items matching the selector, rendered or not
  rows: Array<Record<string, string>>; // by recipe field id, in page order
  atBottom: boolean;
}

// The part of a recipe the page script needs.
export type ExtractRecipe = Pick<Recipe, 'itemSelector' | 'fields'>;

// One isolated world per tab. A navigation destroys it; the first call after
// that fails with "Cannot find context" and builds a new one.
const worlds = new Map<number, number>();

async function world(runId: string, tabId: number): Promise<number> {
  const cached = worlds.get(tabId);
  if (cached != null) return cached;
  const tree = await cdpExec<{ frameTree: { frame: { id: string } } }>(
    runId, tabId, 'Page.getFrameTree',
  );
  const made = await cdpExec<{ executionContextId: number }>(
    runId, tabId, 'Page.createIsolatedWorld',
    { frameId: tree.frameTree.frame.id, worldName: 'browser-agent-collect', grantUniveralAccess: false },
  );
  worlds.set(tabId, made.executionContextId);
  return made.executionContextId;
}

export function forgetWorld(tabId: number): void {
  worlds.delete(tabId);
}

// The expression sent to the page. The trailing newline before ")" keeps a
// trailing line comment in the script from swallowing the call.
export function pageExpression(op: string, arg: unknown): string {
  return `(${PAGE_SCRIPT}\n)[${JSON.stringify(op)}](${JSON.stringify(arg ?? null)})`;
}

interface EvaluateResult<T> {
  result?: { value?: T };
  exceptionDetails?: { text?: string; exception?: { description?: string } };
}

async function pageOp<T>(runId: string, tabId: number, op: string, arg?: unknown): Promise<T> {
  const expression = pageExpression(op, arg);
  for (let attempt = 0; ; attempt++) {
    const contextId = await world(runId, tabId);
    try {
      const res = await cdpExec<EvaluateResult<T>>(runId, tabId, 'Runtime.evaluate', {
        expression, contextId, returnByValue: true,
      });
      if (res.exceptionDetails) {
        const d = res.exceptionDetails;
        throw new Error(`page script failed: ${d.exception?.description ?? d.text ?? 'unknown error'}`);
      }
      return res.result?.value as T;
    } catch (err) {
      worlds.delete(tabId);
      const stale = /context/i.test(String(err));
      if (!stale || attempt >= 1) throw err;
    }
  }
}

export function detectLists(runId: string, tabId: number, max = 3): Promise<DetectResult> {
  return pageOp<DetectResult>(runId, tabId, 'detect', { max });
}

export function extractRows(runId: string, tabId: number, recipe: ExtractRecipe): Promise<ExtractResult> {
  return pageOp<ExtractResult>(runId, tabId, 'extract', {
    itemSelector: recipe.itemSelector,
    fields: recipe.fields.map((f) => ({ id: f.id, path: f.path, attr: f.attr })),
  });
}

export function revealLast(runId: string, tabId: number, itemSelector: string): Promise<number> {
  return pageOp<number>(runId, tabId, 'reveal', { itemSelector });
}

export function outlineItem(runId: string, tabId: number, itemSelector: string, index = 0): Promise<boolean> {
  return pageOp<boolean>(runId, tabId, 'outline', { itemSelector, index });
}

export function clearOutline(runId: string, tabId: number): Promise<boolean> {
  return pageOp<boolean>(runId, tabId, 'clearOutline');
}
