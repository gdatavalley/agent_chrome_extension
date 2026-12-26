import { describe, it, expect } from 'vitest';
import { formatMenu, type IndexedElement } from '../src/agent/perceive';

const el = (index: number, name: string, role = 'link'): IndexedElement => ({ index, role, name, backendNodeId: index });

describe('the element menu sent to the model', () => {
  it('lists every element when the page is small', () => {
    expect(formatMenu([el(1, 'Home'), el(2, 'Search', 'searchbox')])).toBe('1. link "Home"\n2. searchbox "Search"');
  });

  it('shortens very long element names', () => {
    const menu = formatMenu([el(1, 'x'.repeat(5000))]);
    expect(menu.length).toBeLessThan(230);
    expect(menu.endsWith('…"')).toBe(true);
  });

  it('stops at the size cap and says how many elements were left out', () => {
    const many = Array.from({ length: 5000 }, (_, i) => el(i + 1, `Post ${i + 1} ${'y'.repeat(150)}`));
    const menu = formatMenu(many);
    expect(menu.length).toBeLessThanOrEqual(60_000 + 80);
    const lines = menu.split('\n');
    const listed = lines.length - 1;
    expect(lines.at(-1)).toBe(`(${5000 - listed} more elements on this page are not listed)`);
    // Indexes stay the page's own, so the model's choices still map to elements.
    expect(lines[0]!.startsWith('1. link')).toBe(true);
    expect(lines[listed - 1]!.startsWith(`${listed}. link`)).toBe(true);
  });

  it('keeps a page with no elements empty', () => {
    expect(formatMenu([])).toBe('');
  });
});
