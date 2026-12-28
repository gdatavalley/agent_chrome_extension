// Action primitives (spec §2.3, §2.4, §6.2 agent/act.ts).
// Index → backendNodeId → DOM.getBoxModel → centre point → CDP input with
// isTrusted: true. Read-only enforcement and gate classification live in
// guardrails.ts; this module only executes what it is handed.
import { cdpExec, type AxNode } from './cdp';
import { oneLine } from './page-text';
import type { IndexedElement } from './perceive';

export async function resolvePoint(
  runId: string, tabId: number, el: IndexedElement,
): Promise<{ x: number; y: number }> {
  await cdpExec(runId, tabId, 'DOM.scrollIntoViewIfNeeded', { backendNodeId: el.backendNodeId }).catch(() => {});
  const { model } = await cdpExec<{ model: { border: number[] } }>(
    runId, tabId, 'DOM.getBoxModel', { backendNodeId: el.backendNodeId },
  );
  const q = model.border as [number, number, number, number, number, number, number, number];
  return { x: (q[0] + q[2] + q[4] + q[6]) / 4, y: (q[1] + q[3] + q[5] + q[7]) / 4 };
}

export async function click(runId: string, tabId: number, el: IndexedElement): Promise<void> {
  const { x, y } = await resolvePoint(runId, tabId, el);
  await cdpExec(runId, tabId, 'Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await cdpExec(runId, tabId, 'Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}

export async function typeText(runId: string, tabId: number, el: IndexedElement, text: string): Promise<void> {
  await click(runId, tabId, el); // focus first, like a person
  await cdpExec(runId, tabId, 'Input.insertText', { text });
}

export async function scroll(runId: string, tabId: number, direction: 'up' | 'down'): Promise<void> {
  await cdpExec(runId, tabId, 'Input.dispatchMouseEvent', {
    type: 'mouseWheel', x: 200, y: 300, deltaX: 0, deltaY: direction === 'down' ? 480 : -480,
  });
}

export async function navigate(runId: string, tabId: number, url: string): Promise<void> {
  await cdpExec(runId, tabId, 'Page.navigate', { url });
}

// What the element is called right now. Undefined when it is no longer there.
export async function currentName(runId: string, tabId: number, el: IndexedElement): Promise<string | undefined> {
  const res = await cdpExec<{ nodes?: AxNode[] }>(
    runId, tabId, 'Accessibility.getPartialAXTree', { backendNodeId: el.backendNodeId, fetchRelatives: false },
  ).catch(() => undefined);
  const node = res?.nodes?.[0];
  if (!node || node.ignored) return undefined;
  return oneLine(typeof node.name?.value === 'string' ? node.name.value : '');
}

export interface OtherControl { name: string; submit: boolean }

// A click goes to whatever is in front at that point, which may be another
// control than the one picked: a "Next page" drawn over a Delete button and
// letting clicks through is a Delete button. Returns that other control, or
// null when the click reaches the element itself (or its label, or nothing).
export async function otherControlAt(runId: string, tabId: number, el: IndexedElement): Promise<OtherControl | null> {
  const { x, y } = await resolvePoint(runId, tabId, el);
  const { object } = await cdpExec<{ object: { objectId: string } }>(
    runId, tabId, 'DOM.resolveNode', { backendNodeId: el.backendNodeId },
  );
  const res = await cdpExec<{ result?: { value?: OtherControl | null } }>(
    runId, tabId, 'Runtime.callFunctionOn',
    { objectId: object.objectId, returnByValue: true, functionDeclaration: OTHER_CONTROL, arguments: [{ value: x }, { value: y }] },
  );
  const other = res.result?.value;
  return other ? { name: oneLine(other.name), submit: other.submit } : null;
}

const SUBMITS = `function submits(n) {
  const t = (n.getAttribute('type') || '').toLowerCase();
  return t === 'submit' || t === 'image' || n.hasAttribute('formaction')
    || (n.closest('form') != null && n.tagName === 'BUTTON' && t === '');
}`;

const OTHER_CONTROL = `function(x, y) {
  ${SUBMITS}
  const up = (n) => n.parentElement || (n.getRootNode() instanceof ShadowRoot ? n.getRootNode().host : null);
  let top = document.elementFromPoint(x, y);
  while (top && top.shadowRoot) {
    const inner = top.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === top) break;
    top = inner;
  }
  const controls = 'a[href],button,input,select,textarea,summary,label,[role="button"],[role="link"],[role="menuitem"],[role="switch"],[role="checkbox"],[role="option"],[role="tab"],[onclick]';
  let hit = top;
  while (hit && hit !== this && !hit.matches(controls)) hit = up(hit);
  if (!hit) return null;
  for (let n = hit; n; n = up(n)) if (n === this) return null;
  for (let n = this; n; n = up(n)) if (n === hit) return null;
  if (hit.tagName === 'LABEL') {
    if (!hit.control || hit.control === this || this.contains(hit.control)) return null;
    hit = hit.control;
  }
  const words = hit.getAttribute('aria-label') || (/^(submit|button|reset)$/.test(hit.type || '') ? hit.value : '')
    || hit.getAttribute('alt') || hit.innerText || hit.getAttribute('title') || '';
  return { name: String(words).slice(0, 300), submit: submits(hit) };
}`;

// Used by read-only enforcement (§5.1): is this element a submit control?
// Resolves the backend node and inspects it in page context (a read).
export async function isSubmitControl(runId: string, tabId: number, el: IndexedElement): Promise<boolean> {
  try {
    const { object } = await cdpExec<{ object: { objectId: string } }>(
      runId, tabId, 'DOM.resolveNode', { backendNodeId: el.backendNodeId },
    );
    const res = await cdpExec<{ result?: { value?: boolean } }>(
      runId, tabId, 'Runtime.callFunctionOn',
      {
        objectId: object.objectId,
        returnByValue: true,
        functionDeclaration: `function() { ${SUBMITS} return submits(this); }`,
      },
    );
    return res.result?.value !== false;
  } catch {
    return true; // can't prove that it isn't one: read-only means no
  }
}
