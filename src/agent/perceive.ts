// Perception (spec §2.3, §2.4, §6.2 agent/perceive.ts).
// Accessibility.getFullAXTree → trim → enumerate → assign indices.
// Interactive elements become the numbered menu; the full role/depth walk
// feeds the structural fingerprint (§4.1). Password fields are never read
// (§5.2): nodes marked protected are excluded from the menu entirely.
import { cdpExec, type AxNode } from './cdp';
import { oneLine, quoted } from './page-text';

const INTERACTIVE_ROLES = new Set([
  'link', 'button', 'textbox', 'searchbox', 'combobox', 'listbox',
  'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'tab', 'option', 'switch', 'slider', 'spinbutton', 'treeitem',
]);
const NAMELESS_OK = new Set([
  'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton',
]);

export interface IndexedElement {
  index: number;
  role: string;
  name: string;
  backendNodeId: number;
}

export interface Perception {
  url: string;
  title: string;
  elements: IndexedElement[];
  menu: string;
  // The menu again with the page's plain text in its place, for a model that
  // has to say what the page shows. Page text: it goes to a model and nowhere
  // else (PROJECT.md rule 6).
  readable: string;
  roleDepths: Array<{ role: string; depth: number }>;
  rawNodes: number;
  latencyMs: number;
}

// The menu is most of every prompt, so its size is the cost of a step. A long
// feed whose links are named after whole posts could otherwise reach hundreds
// of thousands of characters: slow, costly on the user's own key, and refused
// by our server past its prompt cap (backend/src/proxy.ts).
export const MENU_LIMITS = { maxNameChars: 200, maxMenuChars: 60_000 };

export function formatMenu(
  elements: readonly IndexedElement[],
  limits: { maxNameChars: number; maxMenuChars: number } = MENU_LIMITS,
): string {
  const lines: string[] = [];
  let size = 0;
  for (const e of elements) {
    const line = `${e.index}. ${e.role} ${quoted(e.name, limits.maxNameChars)}`;
    if (size + line.length + 1 > limits.maxMenuChars) {
      lines.push(`(${elements.length - lines.length} more elements on this page are not listed)`);
      break;
    }
    lines.push(line);
    size += line.length + 1;
  }
  return lines.join('\n');
}

// What a person reads on the page, top to bottom: its text in lines, with the
// numbered elements where they stand, so a button belongs to its row. Text
// inside an element is already in its name, and what was typed into a field
// is left out with it. Each line is quoted like a name, so no text can look
// like an element or like the user speaking.
const LINE_ROLES = new Set([
  'row', 'paragraph', 'heading', 'listitem', 'LineBreak', 'table', 'list', 'article', 'region', 'main', 'navigation',
  'banner', 'contentinfo', 'complementary', 'form', 'dialog', 'alert', 'status', 'figure', 'blockquote', 'term', 'definition',
  'LayoutTableRow', 'DescriptionListTerm', 'DescriptionListDetail',
]);
export const READABLE_LIMITS = { maxLineChars: 500, maxChars: 16_000 };

export function formatReadable(
  nodes: readonly AxNode[],
  elements: readonly IndexedElement[],
  limits: { maxLineChars: number; maxChars: number } = READABLE_LIMITS,
): string {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const children = new Set(nodes.flatMap((n) => n.childIds ?? []));
  const byNode = new Map(elements.map((e) => [e.backendNodeId, e]));
  const lines: string[] = [];
  let texts: string[] = [];
  const flush = () => {
    // Not the brackets and separators between links.
    if (texts.some((s) => /[\p{L}\p{N}]/u.test(s))) lines.push(`text ${quoted(texts.join(' | '), limits.maxLineChars)}`);
    texts = [];
  };
  const seen = new Set<string>();
  // An explicit stack: a page can nest deeper than the call stack.
  const stack: Array<AxNode | 'line'> = nodes.filter((n) => !children.has(n.nodeId)).reverse();
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node === 'line') { flush(); continue; }
    if (seen.has(node.nodeId) || isProtected(node)) continue;
    seen.add(node.nodeId);
    const role = axString(node.role);
    if (!node.ignored) {
      const el = node.backendDOMNodeId === undefined ? undefined : byNode.get(node.backendDOMNodeId);
      if (el) {
        flush();
        lines.push(`${el.index}. ${el.role} ${quoted(el.name, MENU_LIMITS.maxNameChars)}`);
        continue;
      }
      if (INTERACTIVE_ROLES.has(role)) continue;
      if (role === 'StaticText') {
        const text = oneLine(axString(node.name)).trim();
        if (text) texts.push(text);
        continue;
      }
    }
    const line = !node.ignored && LINE_ROLES.has(role);
    if (line) { flush(); stack.push('line'); }
    for (const id of [...(node.childIds ?? [])].reverse()) {
      const child = byId.get(id);
      if (child) stack.push(child);
    }
  }
  flush();

  let size = 0;
  const kept = lines.findIndex((l) => (size += l.length + 1) > limits.maxChars);
  return kept < 0 ? lines.join('\n') : [...lines.slice(0, kept), '(the rest of this page is not shown)'].join('\n');
}

function axString(v: unknown): string {
  const val = (v as { value?: unknown } | undefined)?.value;
  return typeof val === 'string' ? val : '';
}

function isProtected(node: AxNode): boolean {
  return (node.properties ?? []).some(
    (p) => p.name === 'protected' && p.value?.value === true,
  );
}

export async function perceive(runId: string, tabId: number): Promise<Perception> {
  const t0 = performance.now();
  const [{ nodes }, layout] = await Promise.all([
    cdpExec<{ nodes: AxNode[] }>(runId, tabId, 'Accessibility.getFullAXTree'),
    cdpExec<{ result?: { value?: { url?: string; title?: string } } }>(
      runId, tabId, 'Runtime.evaluate',
      { expression: '({url: location.href, title: document.title})', returnByValue: true },
    ),
  ]);

  // Depth via BFS over childIds for the fingerprint's shape string.
  const byId = new Map<string, AxNode>(nodes.map((n) => [n.nodeId, n]));
  const roots = nodes.filter((n) => !nodes.some((p) => p.childIds?.includes(n.nodeId)));
  const roleDepths: Array<{ role: string; depth: number }> = [];
  const queue: Array<[AxNode, number]> = roots.map((r) => [r, 0]);
  const seen = new Set<string>();
  while (queue.length > 0) {
    const [node, depth] = queue.shift()!;
    if (seen.has(node.nodeId)) continue;
    seen.add(node.nodeId);
    const role = axString(node.role);
    if (!node.ignored && role) roleDepths.push({ role, depth });
    for (const cid of node.childIds ?? []) {
      const child = byId.get(cid);
      if (child) queue.push([child, depth + 1]);
    }
  }

  const elements: IndexedElement[] = [];
  for (const n of nodes) {
    if (n.ignored || isProtected(n)) continue;
    const role = axString(n.role);
    const name = oneLine(axString(n.name));
    if (INTERACTIVE_ROLES.has(role) && (name.length > 0 || NAMELESS_OK.has(role)) && n.backendDOMNodeId) {
      elements.push({ index: elements.length + 1, role, name, backendNodeId: n.backendDOMNodeId });
    }
  }
  const menu = formatMenu(elements);

  return {
    url: layout.result?.value?.url ?? '',
    title: layout.result?.value?.title ?? '',
    elements,
    menu,
    readable: formatReadable(nodes, elements),
    roleDepths,
    rawNodes: nodes.length,
    latencyMs: performance.now() - t0,
  };
}
