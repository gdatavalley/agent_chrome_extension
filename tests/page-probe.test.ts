// @vitest-environment happy-dom
// The fingerprint taken before and after each action (agent/verify.ts): an
// action that changes nothing is a miss, so typing, ticking, choosing and
// scrolling must each count as a change.
import { beforeEach, describe, expect, it } from 'vitest';
import { PAGE_PROBE } from '../src/agent/verify';

const probe = (): string => new Function(`return ${PAGE_PROBE}`)() as string;
const field = <T extends Element>(selector: string) => document.querySelector(selector) as T;

beforeEach(() => {
  document.title = 'Order desk';
  document.body.innerHTML = `
    <h1>Order desk</h1>
    <input id="code" name="code">
    <input id="pin" type="password">
    <input id="agree" type="checkbox">
    <select id="size"><option value="s">S</option><option value="m">M</option></select>
    <textarea id="note"></textarea>
    <button id="start">Start</button>`;
});

describe('the page fingerprint', () => {
  it('stays the same when nothing changed, a click on a button that does nothing included', () => {
    const before = probe();
    field<HTMLButtonElement>('#start').focus();
    expect(probe()).toBe(before);
  });

  it('changes when text is typed into a field or a text area, though no text on the page changed', () => {
    const before = probe();
    field<HTMLInputElement>('#code').value = 'K7QXR';
    const typed = probe();
    expect(typed).not.toBe(before);
    field<HTMLTextAreaElement>('#note').value = 'Leave at the door';
    expect(probe()).not.toBe(typed);
  });

  it('changes when a box is ticked or another option is chosen', () => {
    const before = probe();
    field<HTMLInputElement>('#agree').checked = true;
    const ticked = probe();
    expect(ticked).not.toBe(before);
    field<HTMLSelectElement>('#size').value = 'm';
    expect(probe()).not.toBe(ticked);
  });

  it('changes when the page scrolls', () => {
    const before = probe();
    window.scrollTo(0, 400);
    expect(probe()).not.toBe(before);
    window.scrollTo(0, 0);
  });

  it('holds no field value, only one number for all of them', () => {
    field<HTMLInputElement>('#code').value = 'K7QXR';
    field<HTMLInputElement>('#pin').value = 'hunter22';
    const p = probe();
    expect(p).not.toContain('K7QXR');
    expect(p).not.toContain('hunter22');
    expect(p.split('|')).toHaveLength(5);
  });
});
