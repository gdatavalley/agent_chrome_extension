// A picture of the page with the private parts covered (tier 3). Everything
// redactText() takes out of the page's text is a black box in the picture,
// and so are password, card and code fields and frames of other sites, whose
// contents can't be checked. The picture is covered here, on the user's
// computer; the uncovered one never leaves this module.
//
// What a black box can't be put on is text inside an image (a scan, a photo,
// an editor that draws its page): nothing says what it reads. The privacy
// policy, onboarding and Settings › Guardrails say so.
import { cdpExec } from './cdp';
import { privateRanges } from '../llm/redact';
import { originKey } from '../shared/origins';

// A box in picture pixels.
export interface Box { x: number; y: number; w: number; h: number }

type Rare<T> = { index: number[]; value: T[] };
type Bounds = [number, number, number, number];

// The parts of DOMSnapshot.captureSnapshot used here. Strings are numbers
// into `strings`; boxes are in picture pixels, from the document's corner.
export interface PageSnapshot {
  strings: string[];
  documents: Array<{
    documentURL?: number;
    scrollOffsetX?: number;
    scrollOffsetY?: number;
    nodes: {
      parentIndex?: number[];
      nodeName?: number[];
      nodeValue?: number[];
      attributes?: number[][];
      textValue?: Rare<number>;
      inputValue?: Rare<number>;
      contentDocumentIndex?: Rare<number>;
    };
    layout: { nodeIndex: number[]; bounds: Bounds[]; text: number[] };
    textBoxes: { layoutIndex: number[]; bounds: Bounds[]; start: number[]; length: number[] };
  }>;
}

const FRAMES = new Set(['IFRAME', 'FRAME', 'FENCEDFRAME', 'OBJECT', 'EMBED', 'PORTAL', 'WEBVIEW']);
const FIELDS = new Set(['INPUT', 'TEXTAREA']);

// Fields that hold a secret by what they are for, whatever is in them.
const PRIVATE_AUTOFILL = /(?:^|\s)(?:current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp(?:-month|-year)?)(?:\s|$)/i;
// The same by the field's name, in the product's six languages.
const PRIVATE_NAME = new RegExp([
  'pass(?:word|wort|code|phrase|wd|port)', 'pwd', 'kennwort', 'contrase(?:n|ñ)a', 'mot.?de.?passe', 'senha', 'palavra.?passe',
  '(?<![a-z])pin(?![a-z])', '(?<![a-z])otp(?![a-z])', 'cvv', 'cvc', 'csc(?![a-z])', 'security.?code', 'card.?(?:num|no(?![a-z]))',
  'iban', 'secret', 'api.?key', 'access.?token',
].join('|'), 'i');
// A secret written out on the page: "Password: hunter2".
const PRIVATE_LINE = /(?:password|passcode|passphrase|passwort|kennwort|contraseña|mot de passe|senha|palavra-passe|\bpin\b|\botp\b|\bcvv\b|\bcvc\b)[^:=\n]{0,20}(?:[:=]|\bis\b)\s*\S/i;

type Doc = PageSnapshot['documents'][number];

function rare(values: Rare<number> | undefined, strings: string[]): Map<number, string> {
  const out = new Map<number, string>();
  values?.index.forEach((node, i) => out.set(node, strings[values.value[i]!] ?? ''));
  return out;
}

const box = ([x, y, w, h]: Bounds): Box => ({ x, y, w, h });

// Neighbouring pieces of text on one line, read as one: a card number is
// often four elements. `spaced` marks a gap that was added in between.
interface Line { text: string; spaced: boolean; parts: Array<{ from: number; to: number; box: Box }> }

function lines(pieces: Array<{ text: string; box: Box }>): Line[] {
  const out: Line[] = [];
  let last: Box | null = null;
  for (const piece of pieces) {
    const line = out[out.length - 1];
    const b = piece.box;
    const overlap = last ? Math.min(last.y + last.h, b.y + b.h) - Math.max(last.y, b.y) : 0;
    const gap = last ? b.x - (last.x + last.w) : 0;
    if (line && last && overlap > Math.min(last.h, b.h) / 2 && gap > -3 && gap < 3 * b.h) {
      if (gap > 0.12 * b.h && !/\s$/.test(line.text) && !/^\s/.test(piece.text)) {
        line.text += ' ';
        line.spaced = true;
      }
      line.parts.push({ from: line.text.length, to: line.text.length + piece.text.length, box: b });
      line.text += piece.text;
    } else {
      out.push({ text: piece.text, spaced: false, parts: [{ from: 0, to: piece.text.length, box: b }] });
    }
    last = b;
  }
  return out;
}

function boxesIn(snap: PageSnapshot, doc: Doc, depth: number): Box[] {
  const { strings } = snap;
  const { nodes, layout, textBoxes } = doc;
  const name = (n: number) => (strings[nodes.nodeName?.[n] ?? -1] ?? '').toUpperCase();
  const attributes = (n: number) => {
    const list = nodes.attributes?.[n] ?? [];
    const out: Record<string, string> = {};
    for (let i = 0; i + 1 < list.length; i += 2) out[(strings[list[i]!] ?? '').toLowerCase()] = strings[list[i + 1]!] ?? '';
    return out;
  };
  const values = new Map([...rare(nodes.textValue, strings), ...rare(nodes.inputValue, strings)]);
  const frames = new Map<number, number>();
  nodes.contentDocumentIndex?.index.forEach((node, i) => frames.set(node, nodes.contentDocumentIndex!.value[i]!));
  const out: Box[] = [];

  // Lists: what the chosen option reads isn't in the layout, so a list with
  // a private option is covered whole.
  const privateLists = new Set<number>();
  nodes.nodeValue?.forEach((v, n) => {
    if (name(n) !== '#TEXT' || !privateRanges(strings[v] ?? '').length) return;
    let inOption = false;
    for (let up = nodes.parentIndex?.[n] ?? -1; up >= 0; up = nodes.parentIndex?.[up] ?? -1) {
      if (name(up) === 'OPTION') inOption = true;
      else if (name(up) === 'SELECT') { if (inOption) privateLists.add(up); return; }
    }
  });

  layout.nodeIndex.forEach((n, i) => {
    const tag = name(n);
    if (FRAMES.has(tag)) {
      const inside = snap.documents[frames.get(n) ?? -1];
      // Another site's frame can't be read, so it is covered whole; so is one
      // with anything private in it.
      if (!inside || depth > 5 || boxesIn(snap, inside, depth + 1).length > 0) out.push(box(layout.bounds[i]!));
    } else if (FIELDS.has(tag)) {
      const a = attributes(n);
      const value = values.get(n);
      const secret = (a.type ?? '').toLowerCase() === 'password' || PRIVATE_AUTOFILL.test(a.autocomplete ?? '')
        || PRIVATE_NAME.test(`${a.name ?? ''} ${a.id ?? ''} ${a.placeholder ?? ''} ${a['aria-label'] ?? ''}`);
      // An empty field shows only its hint, which helps the agent.
      if (secret ? value !== '' : privateRanges(value ?? '').length > 0) out.push(box(layout.bounds[i]!));
    } else if (tag === 'SELECT' && privateLists.has(n)) {
      out.push(box(layout.bounds[i]!));
    }
  });

  const boxed = new Set(textBoxes.layoutIndex);
  const pieces = textBoxes.layoutIndex.map((li, i) => ({
    text: (strings[layout.text[li]!] ?? '').substr(textBoxes.start[i]!, textBoxes.length[i]!),
    box: box(textBoxes.bounds[i]!),
  }));
  // Text without line boxes of its own is judged, and covered, as a whole.
  layout.text.forEach((s, li) => {
    if (s >= 0 && !boxed.has(li)) pieces.push({ text: strings[s] ?? '', box: box(layout.bounds[li]!) });
  });
  for (const line of lines(pieces)) {
    if (PRIVATE_LINE.test(line.text)) {
      out.push(...line.parts.map((p) => p.box));
      continue;
    }
    for (const range of privateRanges(line.text)) {
      const parts = line.parts.filter((p) => p.from < range.end && p.to > range.start);
      // Numbers that only line up (a row of a table) are private together
      // only when they make a real card number, IBAN or key.
      const together = range.sure || parts.length === 1 || !line.spaced;
      for (const p of parts) if (together || privateRanges(line.text.slice(p.from, p.to)).length) out.push(p.box);
    }
  }
  return out;
}

export interface View { url: string; width: number; height: number; boxes: Box[] }

// Every box to cover, in the picture's own pixels, cut to what it shows.
export function privateBoxes(snap: PageSnapshot, view: { width: number; height: number }): Box[] {
  const top = snap.documents[0];
  if (!top) return [];
  const dx = top.scrollOffsetX ?? 0;
  const dy = top.scrollOffsetY ?? 0;
  const seen = new Set<string>();
  const out: Box[] = [];
  for (const b of boxesIn(snap, top, 0)) {
    if (b.w < 1 || b.h < 1) continue;
    // A little wider than the text: letters reach over their box.
    const pad = Math.max(2, b.h * 0.1);
    const x = Math.max(0, Math.floor(b.x - dx - pad));
    const y = Math.max(0, Math.floor(b.y - dy - pad));
    const right = Math.min(view.width, Math.ceil(b.x - dx + b.w + pad));
    const bottom = Math.min(view.height, Math.ceil(b.y - dy + b.h + pad));
    if (right <= x || bottom <= y) continue;
    const id = `${x},${y},${right},${bottom}`;
    if (!seen.has(id)) out.push({ x, y, w: right - x, h: bottom - y });
    seen.add(id);
  }
  return out;
}

// Wide enough for the scroll bar, which the picture has and the view hasn't.
const SCROLL_BAR = 40;

async function look(runId: string, tabId: number): Promise<View | null> {
  const [snap, metrics] = await Promise.all([
    cdpExec<PageSnapshot>(runId, tabId, 'DOMSnapshot.captureSnapshot', { computedStyles: [] }),
    cdpExec<{
      visualViewport: { clientWidth: number; clientHeight: number; scale: number };
      cssVisualViewport: { clientWidth: number };
    }>(runId, tabId, 'Page.getLayoutMetrics'),
  ]);
  const v = metrics.visualViewport;
  // Zoomed in with two fingers: the boxes would land in the wrong place.
  if (!snap.documents[0] || Math.abs(v.scale - 1) > 0.01) return null;
  const perPixel = v.clientWidth / (metrics.cssVisualViewport.clientWidth || v.clientWidth);
  const size = { width: v.clientWidth + SCROLL_BAR * perPixel, height: v.clientHeight + SCROLL_BAR * perPixel };
  return {
    url: snap.strings[snap.documents[0].documentURL ?? -1] ?? '',
    ...size,
    boxes: privateBoxes(snap, size),
  };
}

export function sameView(a: View, b: View): boolean {
  return a.url === b.url && a.width === b.width && a.height === b.height && a.boxes.length === b.boxes.length
    && a.boxes.every((p, i) => {
      const q = b.boxes[i]!;
      return [p.x - q.x, p.y - q.y, p.w - q.w, p.h - q.h].every((d) => Math.abs(d) <= 1);
    });
}

function fromBase64(data: string): Uint8Array<ArrayBuffer> {
  const raw = atob(data);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let raw = '';
  for (let i = 0; i < bytes.length; i += 0x8000) raw += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(raw);
}

async function cover(jpeg: string, view: View): Promise<string | undefined> {
  const picture = await createImageBitmap(new Blob([fromBase64(jpeg)], { type: 'image/jpeg' }));
  try {
    // Another size than the boxes were measured for: they wouldn't fit.
    if (picture.width > view.width + 2 || picture.width < view.width - 2 * SCROLL_BAR - 80) return undefined;
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(picture, 0, 0);
    ctx.fillStyle = '#000';
    for (const b of view.boxes) ctx.fillRect(b.x, b.y, b.w, b.h);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.6 });
    return toBase64(new Uint8Array(await blob.arrayBuffer()));
  } finally {
    picture.close();
  }
}

/** The visible page as a JPEG (base64) with the private parts covered. The
 *  page is measured before and after the picture is taken: if anything
 *  private moved meanwhile, it is taken again, and after three tries there is
 *  no picture. Undefined on any failure, never an uncovered picture. */
// url: the page the run is looking at. If the tab has moved to another site
// since, there is no picture: that page hasn't been checked.
export async function takePicture(runId: string, tabId: number, url: string): Promise<string | undefined> {
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 300));
      const before = await look(runId, tabId);
      if (!before || originKey(before.url) !== originKey(url)) return undefined;
      const { data } = await cdpExec<{ data: string }>(runId, tabId, 'Page.captureScreenshot', { format: 'jpeg', quality: 80 });
      const after = await look(runId, tabId);
      if (after && sameView(before, after)) return await cover(data, before);
    }
  } catch { /* no picture never blocks the run */ }
  return undefined;
}
