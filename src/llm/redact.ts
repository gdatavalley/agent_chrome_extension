// Redaction before prompt construction (spec §5.2 Data).
// Runs on every page-state payload before it leaves the machine. Password
// fields are excluded earlier, at perception time — this layer catches
// sensitive values in ordinary page text.
import type { Msg, Params } from '../i18n/core';

// API keys in the formats the providers use (work package E). A page can show
// one, an error can repeat one: neither may reach a model, a step, a run or a
// table. Tight on purpose: "sk-" followed by a hyphenated slug ("sk-learning-
// path-2024") is a link, not a key, so the generic forms need a long run of
// letters and digits with no hyphen.
const KEY_PATTERNS: RegExp[] = [
  /\bsk-or-v1-[0-9a-f]{32,}/gi, // OpenRouter
  /\bsk-ant-[A-Za-z0-9_-]{20,}/g, // Anthropic
  /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/g, // OpenAI project, service and admin keys
  /\bsk-[A-Za-z0-9]{32,}/g, // older OpenAI keys, and others in the same form
  /\bAIza[0-9A-Za-z_-]{35}/g, // Google
  /\bAQ\.[A-Za-z0-9_-]{40,}/g, // Google, the newer format
  /\boc_[A-Za-z0-9]{2,8}_[A-Za-z0-9]{8,}_[A-Za-z0-9]{20,}/g, // OpenCode
];

// Keys only: for what is stored on this computer (steps, errors, collected
// rows), where the number rules below would spoil links and ids.
export function redactKeys(input: string, extra: readonly string[] = []): string {
  let out = input;
  for (const re of KEY_PATTERNS) out = out.replace(re, '[key]');
  // A key in a format the patterns miss, given by value.
  for (const value of extra) {
    if (value.length >= 8) out = out.split(value).join('[key]');
  }
  return out;
}

// Every string in a parsed answer (the model's action), at any depth.
export function redactKeysDeep<T>(value: T): T {
  if (typeof value === 'string') return redactKeys(value) as T;
  if (Array.isArray(value)) return value.map((v) => redactKeysDeep(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = redactKeysDeep(v);
    return out as T;
  }
  return value;
}

// The same, on a stored sentence's parameters (a step can quote a page).
export function redactMsgKeys<M extends Msg | undefined>(m: M): M {
  if (!m?.params) return m;
  const params: Params = {};
  for (const [name, value] of Object.entries(m.params)) {
    params[name] = typeof value === 'string' ? redactKeys(value)
      : typeof value === 'number' ? value : redactMsgKeys(value);
  }
  return { ...m, params };
}

const PATTERNS: Array<{ name: string; re: RegExp; replacement: string }> = [
  // IBAN first — its digit groups otherwise match the card/number patterns.
  // Groups are 2–4 chars because real IBANs end with a short group; the
  // replacer validates the overall 15–34 length.
  { name: 'iban', re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{2,4}){3,9}\b/g, replacement: '[iban]' },
  // Card numbers: 13–19 digits, separators only BETWEEN digits
  { name: 'card', re: /\b\d(?:[ -]?\d){12,18}\b/g, replacement: '[card]' },
  // Long digit runs (national IDs, account numbers)
  { name: 'long-digits', re: /\b\d{8,}\b/g, replacement: '[number]' },
];

// Luhn check to avoid redacting innocent digit runs that look card-shaped.
function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

// The check digits of an IBAN (ISO 7064, mod 97).
function ibanChecks(compact: string): boolean {
  let rest = 0;
  for (const c of compact.slice(4) + compact.slice(0, 4)) {
    const n = parseInt(c, 36);
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97;
  }
  return rest === 1;
}

// A private value in a text: where it is, and whether it is certainly one (a
// key, a card number or an IBAN whose check digits fit).
export interface PrivateRange { start: number; end: number; sure: boolean }

/** What redactText() would take out of `text`, by position: the same rules,
 *  for covering it in a picture (agent/picture.ts). */
export function privateRanges(text: string): PrivateRange[] {
  const out: PrivateRange[] = [];
  for (const re of KEY_PATTERNS) {
    for (const m of text.matchAll(re)) out.push({ start: m.index, end: m.index + m[0].length, sure: true });
  }
  for (const p of PATTERNS) {
    for (const m of text.matchAll(p.re)) {
      const compact = m[0].replace(/[\s-]/g, '');
      if (p.name === 'iban' && (compact.length < 15 || compact.length > 34)) continue;
      const sure = p.name === 'iban' ? ibanChecks(compact) : p.name === 'card' && luhn(compact);
      out.push({ start: m.index, end: m.index + m[0].length, sure });
    }
  }
  return out;
}

export function redactText(input: string, extraPatterns: RegExp[] = []): string {
  // Keys first: a key's digits would otherwise be cut up by the number rules.
  let out = redactKeys(input);
  // Patterns apply in array order — IBAN before card before long-digits,
  // or the digit groups inside an IBAN get eaten by the generic patterns.
  for (const p of PATTERNS) {
    if (p.name === 'card') {
      out = out.replace(p.re, (m) => {
        const digits = m.replace(/\D/g, '');
        return luhn(digits) ? '[card]' : '[number]';
      });
    } else if (p.name === 'iban') {
      out = out.replace(p.re, (m) => {
        const compact = m.replace(/\s/g, '');
        return compact.length >= 15 && compact.length <= 34 ? '[iban]' : m;
      });
    } else {
      out = out.replace(p.re, p.replacement);
    }
  }
  for (const re of extraPatterns) out = out.replace(re, '[redacted]');
  return out;
}
