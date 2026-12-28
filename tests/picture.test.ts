import { describe, expect, it } from 'vitest';
import { privateBoxes, sameView, type PageSnapshot } from '../src/agent/picture';
import { privateRanges, redactText } from '../src/llm/redact';
import { FAKE_KEYS } from './fake-keys';

// A page as DOMSnapshot.captureSnapshot reports it, from a short list of
// elements. Every box is [x, y, w, h] in picture pixels.
type B = [number, number, number, number];
type El = { tag: string; box?: B; text?: string; attrs?: Record<string, string>; value?: string; frame?: El[]; options?: string[] };

function snapshot(page: El[], scroll: [number, number] = [0, 0]): PageSnapshot {
  const strings: string[] = [];
  const s = (v: string) => {
    if (!strings.includes(v)) strings.push(v);
    return strings.indexOf(v);
  };
  const documents: PageSnapshot['documents'] = [];
  const add = (els: El[], offset: [number, number]) => {
    const at = documents.length;
    const inputValue = { index: [] as number[], value: [] as number[] };
    const frames = { index: [] as number[], value: [] as number[] };
    const nodes = { parentIndex: [-1], nodeName: [s('BODY')], nodeValue: [-1], attributes: [[]] as number[][], inputValue, contentDocumentIndex: frames };
    const layout = { nodeIndex: [] as number[], bounds: [] as B[], text: [] as number[] };
    const textBoxes = { layoutIndex: [] as number[], bounds: [] as B[], start: [] as number[], length: [] as number[] };
    documents.push({ documentURL: s('https://acme.test/'), scrollOffsetX: offset[0], scrollOffsetY: offset[1], nodes, layout, textBoxes });
    const node = (name: string, parent = 0, value = -1, attrs: Record<string, string> = {}) => {
      nodes.parentIndex.push(parent);
      nodes.nodeName.push(s(name));
      nodes.nodeValue.push(value);
      nodes.attributes.push(Object.entries(attrs).flatMap(([k, v]) => [s(k), s(v)]));
      return nodes.nodeName.length - 1;
    };
    for (const el of els) {
      const n = el.tag === '#text' ? node('#text', 0, s(el.text ?? '')) : node(el.tag, 0, -1, el.attrs);
      if (el.value !== undefined) { inputValue.index.push(n); inputValue.value.push(s(el.value)); }
      for (const o of el.options ?? []) node('#text', node('OPTION', n), s(o));
      if (el.box) {
        layout.nodeIndex.push(n);
        layout.bounds.push(el.box);
        layout.text.push(el.text === undefined ? -1 : s(el.text));
        if (el.text !== undefined) {
          textBoxes.layoutIndex.push(layout.text.length - 1);
          textBoxes.bounds.push(el.box);
          textBoxes.start.push(0);
          textBoxes.length.push(el.text.length);
        }
      }
      if (el.frame) { frames.index.push(n); frames.value.push(documents.length); add(el.frame, [0, 0]); }
    }
    return at;
  };
  add(page, scroll);
  return { strings, documents };
}

const VIEW = { width: 800, height: 600 };
const covered = (page: El[], scroll?: [number, number]) => privateBoxes(snapshot(page, scroll), VIEW);
const text = (t: string, box: B = [20, 100, 200, 16]): El => ({ tag: '#text', text: t, box });
const input = (attrs: Record<string, string>, value?: string): El => ({ tag: 'INPUT', attrs, value, box: [20, 200, 180, 24] });

describe('privateRanges', () => {
  const samples = [
    'Card 4111 1111 1111 1111 on file', 'IBAN DE89 3704 0044 0532 0130 00', 'Account 123456789012', 'Order 1234567', 'Pay €1,250.00 by 12/03',
    `key ${FAKE_KEYS.openai}`, `key ${FAKE_KEYS.google}`, 'Call back Monday at 9', '4111-1111-1111-1112', 'IT60 X054 2811 1010 0000 0123 456',
  ];
  it('finds something exactly when redactText takes something out', () => {
    for (const s of samples) expect(privateRanges(s).length > 0, s).toBe(redactText(s) !== s);
  });
  it('knows a real card number and IBAN from numbers that only look like one', () => {
    expect(privateRanges('4111 1111 1111 1111')[0]?.sure).toBe(true);
    expect(privateRanges('4111 1111 1111 1112')[0]?.sure).toBe(false);
    expect(privateRanges('DE89 3704 0044 0532 0130 00').some((r) => r.sure)).toBe(true);
    expect(privateRanges('DE88 3704 0044 0532 0130 00').some((r) => r.sure)).toBe(false);
  });
});

describe('privateBoxes (what is covered in a picture of the page)', () => {
  it('covers the line with a card, an IBAN, a long number or a key, and nothing else', () => {
    for (const t of ['Card 4111 1111 1111 1111', 'DE89 3704 0044 0532 0130 00', 'Account 123456789012', `Key ${FAKE_KEYS.anthropic}`, 'Password: hunter2', 'Mot de passe : azerty', 'PIN is 4821']) {
      expect(covered([text(t), text('Ordinary text', [20, 300, 90, 16])]), t).toEqual([{ x: 18, y: 98, w: 204, h: 20 }]);
    }
    expect(covered([text('Order 1234567 is on its way'), text('Reset password', [20, 300, 90, 16])])).toEqual([]);
  });

  it('puts the box where the page is scrolled to, and leaves out what is not in view', () => {
    expect(covered([text('Account 123456789012', [20, 900, 200, 16])], [0, 800])).toEqual([{ x: 18, y: 98, w: 204, h: 20 }]);
    expect(covered([text('Account 123456789012', [20, 900, 200, 16])])).toEqual([]);
  });

  it('puts a number split over neighbouring elements together', () => {
    const four = (d: string[], y = 100): El[] => d.map((t, i) => text(t, [20 + i * 40, y, 34, 16]));
    expect(covered(four(['4111', '1111', '1111', '1111']))).toHaveLength(4);
    // A row of figures that only adds up to 16 digits stays readable.
    expect(covered(four(['2026', '1200', '3400', '5600']))).toEqual([]);
    // Four lines are four texts.
    expect(covered(['4111', '1111', '1111', '1111'].map((t, i) => text(t, [20, 100 + i * 30, 34, 16])))).toEqual([]);
  });

  it('covers filled password, card and code fields, by type, purpose or name', () => {
    for (const attrs of [
      { type: 'password' }, { type: 'text', autocomplete: 'current-password' }, { autocomplete: 'section-pay cc-number' }, { autocomplete: 'one-time-code' },
      { name: 'userPassword' }, { id: 'card_number' }, { 'aria-label': 'Contraseña' }, { placeholder: 'Mot de passe' }, { name: 'pin' }, { name: 'cvc2' }, { name: 'apiKey' },
    ] as Array<Record<string, string>>) {
      expect(covered([input(attrs, 'x7')]), JSON.stringify(attrs)).toHaveLength(1);
      expect(covered([input(attrs, '')]), `empty ${JSON.stringify(attrs)}`).toEqual([]);
      expect(covered([input(attrs)]), `contents unknown ${JSON.stringify(attrs)}`).toHaveLength(1);
    }
    for (const name of ['shipping', 'company', 'search', 'opinion', 'description']) expect(covered([input({ name }, 'hello')]), name).toEqual([]);
  });

  it('covers any field that holds a private value', () => {
    expect(covered([input({ name: 'note' }, 'IBAN DE89 3704 0044 0532 0130 00')])).toHaveLength(1);
    expect(covered([{ tag: 'SELECT', box: [20, 200, 180, 24], options: ['Main account', 'Savings 123456789012'] }])).toHaveLength(1);
    expect(covered([{ tag: 'SELECT', box: [20, 200, 180, 24], options: ['Italy', 'France'] }])).toEqual([]);
  });

  it('covers frames it cannot read, and frames with something private inside', () => {
    const frame = (inside?: El[]): El => ({ tag: 'IFRAME', box: [20, 300, 300, 100], frame: inside });
    expect(covered([frame()])).toHaveLength(1);
    expect(covered([frame([text('Hello')])])).toEqual([]);
    expect(covered([frame([text('Card 4111 1111 1111 1111')])])).toHaveLength(1);
    expect(covered([frame([frame()])])).toHaveLength(1);
    expect(covered([{ tag: 'EMBED', box: [0, 0, 800, 600] }])).toEqual([{ x: 0, y: 0, w: 800, h: 600 }]);
  });
});

describe('sameView', () => {
  const v = { url: 'https://acme.test/', width: 800, height: 600, boxes: [{ x: 10, y: 10, w: 50, h: 20 }] };
  it('is false when a private part moved, came, went, or the page changed', () => {
    expect(sameView(v, { ...v })).toBe(true);
    expect(sameView(v, { ...v, boxes: [{ x: 10, y: 60, w: 50, h: 20 }] })).toBe(false);
    expect(sameView(v, { ...v, boxes: [] })).toBe(false);
    expect(sameView(v, { ...v, url: 'https://acme.test/2' })).toBe(false);
  });
});
