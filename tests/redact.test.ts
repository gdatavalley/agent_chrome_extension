import { describe, it, expect } from 'vitest';
import { redactKeys, redactKeysDeep, redactMsgKeys, redactText } from '../src/llm/redact';
import { msg } from '../src/i18n/core';
import { FAKE_KEYS, ODD_KEY } from './fake-keys';

describe('redactKeys (work package E)', () => {
  it('removes a key in every provider format, wherever it sits in the text', () => {
    for (const key of Object.values(FAKE_KEYS)) {
      expect(redactKeys(`Your key: ${key}`)).toBe('Your key: [key]');
      expect(redactKeys(`"${key}"`)).toBe('"[key]"');
      expect(redactKeys(`https://evil.test/?k=${key}&x=1`)).toBe('https://evil.test/?k=[key]&x=1');
      expect(redactText(`page says ${key}`)).toBe('page says [key]');
    }
  });

  it('leaves links and words that only start the same way', () => {
    for (const text of [
      'https://blog.example/sk-learning-path-for-beginners-2024',
      'task-management-tools-for-small-teams',
      'Ask-the-expert session',
      'AIza is a name',
      'sk-123',
      'AQ. is a heading; AQ.section-2 and AQ.v1',
    ]) expect(redactKeys(text)).toBe(text);
  });

  it('removes a key given by value, whatever its format', () => {
    expect(redactKeys(`use ${ODD_KEY} here`)).toBe(`use ${ODD_KEY} here`);
    expect(redactKeys(`use ${ODD_KEY} here`, [ODD_KEY])).toBe('use [key] here');
    expect(redactKeys('nothing to see', ['short'])).toBe('nothing to see');
  });

  it('reaches every string of a model answer and of a stored sentence', () => {
    const action = { action: 'type', index: 3, text: FAKE_KEYS.openai, extra: [{ deep: FAKE_KEYS.google }] };
    expect(redactKeysDeep(action)).toEqual({ action: 'type', index: 3, text: '[key]', extra: [{ deep: '[key]' }] });
    const m = msg('gate.detail.neverTouch', { name: `Copy ${FAKE_KEYS.anthropic}`, inner: msg('log.keySite', { site: FAKE_KEYS.google }), n: 2 });
    expect(redactMsgKeys(m)).toEqual(msg('gate.detail.neverTouch', { name: 'Copy [key]', inner: msg('log.keySite', { site: '[key]' }), n: 2 }));
    expect(redactMsgKeys(undefined)).toBeUndefined();
  });
});

describe('redactText (§5.2)', () => {
  it('redacts Luhn-valid card numbers', () => {
    expect(redactText('pay 4111 1111 1111 1111 now')).toBe('pay [card] now');
    expect(redactText('4111-1111-1111-1111')).toBe('[card]');
  });

  it('redacts long digit runs that fail Luhn as generic numbers', () => {
    expect(redactText('account 12345678901234567')).toBe('account [number]');
  });

  it('redacts IBANs', () => {
    expect(redactText('IBAN GB29 NWBK 6016 1331 9268 19')).toBe('IBAN [iban]');
  });

  it('leaves ordinary text and short numbers untouched', () => {
    expect(redactText('8 invoices on page 2 of 3')).toBe('8 invoices on page 2 of 3');
    expect(redactText('Clicked Download all')).toBe('Clicked Download all');
  });

  it('applies caller-supplied patterns', () => {
    expect(redactText('token abc123', [/abc123/])).toBe('token [redacted]');
  });
});
