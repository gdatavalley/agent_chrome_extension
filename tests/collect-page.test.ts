// @vitest-environment happy-dom
// The Collect data page script, run against page fixtures in a DOM. The DOM
// has no layout, so the script treats every element as rendered.
import { beforeEach, describe, expect, it } from 'vitest';
import PAGE_SCRIPT from '../src/collect/page-script.js?raw';
import { pageExpression } from '../src/collect/extract';
import type { Candidate, CandidateField, DetectResult } from '../src/shared/types';
import { feedPage, feedPost, invoicesPage, newsPage, splitRowsPage } from './fixtures/collect';

interface Api {
  version: number;
  detect(arg?: { max?: number }): DetectResult;
  extract(recipe: { itemSelector: string; fields: Array<{ id: string; path: string; attr: string }> }): {
    rows: Array<Record<string, string>>;
    total: number;
    atBottom: boolean;
  };
  reveal(arg: { itemSelector: string }): number;
  outline(arg: { itemSelector: string; index?: number }): boolean;
  clearOutline(): boolean;
}

// Fresh each time: the script reads the page's layout state when it loads.
const api = (): Api => new Function(`return (${PAGE_SCRIPT}\n)`)() as Api;

const set = (html: string) => {
  document.body.innerHTML = html;
};

const byKind = (c: Candidate, kind: string) => c.fields.filter((f) => f.kind === kind);
const recipeOf = (c: Candidate, fields: CandidateField[] = c.fields) => ({
  itemSelector: c.itemSelector,
  fields: fields.map((f) => ({ id: f.id, path: f.path, attr: f.attr })),
});

beforeEach(() => set(''));

describe('page script: social feed', () => {
  it('finds the posts, not the navigation or the sidebar', () => {
    set(feedPage({ posts: 8 }));
    const { candidates } = api().detect();
    const top = candidates[0]!;
    expect(top.count).toBe(8);
    expect(document.querySelectorAll(top.itemSelector)).toHaveLength(8);
    expect(document.querySelector(top.itemSelector)!.className).toBe('post');
    // Nothing from the header nav is a candidate.
    for (const c of candidates) {
      expect(document.querySelector(c.itemSelector)!.closest('nav, header')).toBeNull();
    }
  });

  it('reads the post as one text, with links, dates, images and a video still', () => {
    set(feedPage({ posts: 8 }));
    const top = api().detect().candidates[0]!;
    const texts = byKind(top, 'text').flatMap((f) => f.samples);
    expect(texts.some((t) => t.startsWith('Post 1008: notes on growing') && t.includes('Second line'))).toBe(true);
    expect(byKind(top, 'link').some((f) => f.samples[0]!.includes('/posts/1008'))).toBe(true);
    expect(byKind(top, 'date')[0]!.samples[0]).toMatch(/^2026-12-/);
    // The lazy image's real address, not the placeholder.
    const image = byKind(top, 'image').find((f) => f.samples[0]!.includes('/img/post-'));
    expect(image).toBeDefined();
    expect(image!.fill).toBe(0.5);
    expect(byKind(top, 'number').some((f) => f.samples.includes('10'))).toBe(true);
  });

  it('drops buttons, screen-reader copies and repeated boilerplate', () => {
    set(feedPage({ posts: 8 }));
    const top = api().detect().candidates[0]!;
    const samples = top.fields.flatMap((f) => f.samples);
    expect(samples).not.toContain('Like');
    expect(samples).not.toContain('Open'); // same text on every post
    expect(samples.some((s) => s.includes('posted this'))).toBe(false);
    expect(top.fields.length).toBeLessThanOrEqual(15);
    expect(top.fields.map((f) => f.id)).toEqual(top.fields.map((_, i) => `f${i + 1}`));
  });

  it('extracts every post with a recipe, including a post that lacks a field', () => {
    set(feedPage({ posts: 8 }));
    const top = api().detect().candidates[0]!;
    const res = api().extract(recipeOf(top));
    expect(res.rows).toHaveLength(8);
    const image = byKind(top, 'image').find((f) => f.samples[0]!.includes('/img/post-'))!;
    expect(res.rows[0]![image.id]).toMatch(/\/img\/post-1008\.png$/);
    expect(res.rows[1]![image.id]).toBe(''); // odd posts have no image
  });

  it('matches posts across batch containers with one selector', () => {
    set(feedPage({ posts: 9, batches: 3 }));
    const top = api().detect().candidates[0]!;
    expect(top.count).toBe(9);
    expect(api().extract(recipeOf(top)).rows).toHaveLength(9);
  });

  it('keeps working after new posts are added at the top', () => {
    set(feedPage({ posts: 6 }));
    const top = api().detect().candidates[0]!;
    const link = byKind(top, 'link').find((f) => f.samples[0]!.includes('/posts/'))!;
    const feed = document.querySelector('.feed-batch')!;
    // prepend, not insertAdjacentHTML: happy-dom reverses the nodes of an
    // 'afterbegin' insert.
    const fresh = document.createElement('div');
    fresh.innerHTML = feedPost(2001, 0) + feedPost(2000, 1);
    feed.prepend(...Array.from(fresh.children));
    const rows = api().extract(recipeOf(top, [link])).rows;
    expect(rows).toHaveLength(8);
    expect(rows[0]![link.id]).toContain('/posts/2001');
  });
});

describe('page script: invoice table', () => {
  it('finds the rows and types the columns', () => {
    set(invoicesPage());
    const top = api().detect().candidates[0]!;
    expect(top.count).toBe(8);
    expect(document.querySelector(top.itemSelector)!.localName).toBe('tr');
    const kinds = top.fields.map((f) => f.kind);
    expect(kinds).toContain('date');
    expect(kinds).toContain('number');
    expect(kinds).toContain('link');
    // "Download" is the same on every row: only its link is a field.
    expect(top.fields.flatMap((f) => f.samples)).not.toContain('Download');
    // The header row is not an item.
    expect(api().extract(recipeOf(top)).rows.every((r) => !Object.values(r).includes('Vendor'))).toBe(true);
  });

  it('reads each cell as its own column', () => {
    set(invoicesPage());
    const top = api().detect().candidates[0]!;
    const row = api().extract(recipeOf(top)).rows[0]!;
    const values = Object.values(row);
    expect(values).toContain('Northgate');
    expect(values).toContain('INV-2026-0710');
    expect(values).toContain('€1200.00');
  });
});

describe('page script: items spread over several rows', () => {
  const read = (c: Candidate) => api().extract(recipeOf(c)).rows;

  it('joins the title row and the details row of each story', () => {
    set(splitRowsPage());
    const top = api().detect().candidates[0]!;
    expect(top.count).toBe(8);
    const rows = read(top);
    expect(rows).toHaveLength(8);
    expect(Object.values(rows[1]!)).toEqual(expect.arrayContaining([
      'https://site2.example/a', 'Story number 2', '22 points', 'ann2', '2 hours ago', '6 comments',
    ]));
  });

  it('leaves blank what one item lacks, and never takes it from the next', () => {
    set(splitRowsPage());
    const top = api().detect().candidates[0]!;
    const points = top.fields.find((f) => f.samples[0] === '11 points')!;
    expect(read(top).map((r) => r[points.id])).toEqual(['11 points', '22 points', '33 points', '', '55 points', '66 points', '77 points', '88 points']);
    // Without its details row, a story doesn't read the following story's.
    document.querySelectorAll('.subtext')[1]!.parentElement!.remove();
    document.querySelectorAll('.spacer')[1]!.remove();
    expect(read(top)[1]![points.id]).toBe('');
    expect(read(top)[2]![points.id]).toBe('33 points');
  });

  it('joins a term and its description', () => {
    set(`<dl class="faq">${['Shipping', 'Returns', 'Payment', 'Warranty', 'Contact'].map((t) => `<dt>${t}</dt><dd>All about ${t.toLowerCase()} here</dd>`).join('')}</dl>`);
    const top = api().detect().candidates[0]!;
    expect(read(top).map((r) => Object.values(r))).toContainEqual(['Returns', 'All about returns here']);
    expect(top.count).toBe(5);
  });

  it('keeps rows that only alternate in colour as items of their own', () => {
    set(`<table><tbody>${[...Array(8)].map((_, i) => `<tr class="row-${i % 2 ? 'b' : 'a'}"><td>Item ${i}</td><td>${i * 7}.50</td></tr>`).join('')}</tbody></table>`);
    for (const c of api().detect().candidates) expect(c.fields.every((f) => !f.path.startsWith('+'))).toBe(true);
  });
});

describe('page script: news list among clutter', () => {
  it('prefers the stories over tags, menus and the footer', () => {
    set(newsPage());
    const top = api().detect().candidates[0]!;
    expect(document.querySelector(top.itemSelector)!.className).toBe('story');
    expect(top.count).toBe(6);
    const link = byKind(top, 'link')[0]!;
    expect(link.samples[0]).toBe('https://news.example/story/1');
  });

  it('offers at most the number of lists asked for', () => {
    set(newsPage());
    expect(api().detect({ max: 1 }).candidates).toHaveLength(1);
  });
});

describe('page script: outline', () => {
  it('marks one item and clears it again', () => {
    set(feedPage({ posts: 4 }));
    const top = api().detect().candidates[0]!;
    expect(api().outline({ itemSelector: top.itemSelector, index: 1 })).toBe(true);
    const marked = document.querySelectorAll('[data-ba-outline]');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toBe(document.querySelectorAll(top.itemSelector)[1]);
    api().clearOutline();
    expect(document.querySelectorAll('[data-ba-outline]')).toHaveLength(0);
    expect((document.querySelectorAll(top.itemSelector)[1] as HTMLElement).style.outline).toBe('');
  });

  it('says so when there is no such item', () => {
    set(feedPage({ posts: 4 }));
    expect(api().outline({ itemSelector: '.nothing-here' })).toBe(false);
  });
});

describe('page script: reveal', () => {
  it('brings the last item into view and counts the items', () => {
    set(feedPage({ posts: 4 }));
    const top = api().detect().candidates[0]!;
    const items = document.querySelectorAll(top.itemSelector);
    const last = items[items.length - 1] as HTMLElement;
    let revealed: Element | null = null;
    last.scrollIntoView = function (this: Element) { revealed = this; };
    expect(api().reveal({ itemSelector: top.itemSelector })).toBe(items.length);
    expect(revealed).toBe(last);
  });

  it('does nothing when there are no items', () => {
    set(feedPage({ posts: 4 }));
    expect(api().reveal({ itemSelector: '.nothing-here' })).toBe(0);
  });
});

describe('page script: the expression sent over CDP', () => {
  it('evaluates to the result of the operation', () => {
    set(newsPage());
    const result = new Function(`return ${pageExpression('detect', { max: 2 })}`)() as DetectResult;
    expect(result.candidates.length).toBeLessThanOrEqual(2);
    expect(result.url).toBe(location.href);
  });
});
