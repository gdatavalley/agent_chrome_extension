// Made-up API keys in each provider's format, put together at run time so the
// source never holds anything that looks like a real key.
const body = (n: number, chars = 'aB3dE6gH9k') => chars.repeat(Math.ceil(n / chars.length)).slice(0, n);

export const FAKE_KEYS = {
  openai: `sk-proj-${body(48)}_${body(20)}`,
  openaiOld: `sk-${body(48)}`,
  anthropic: `sk-ant-api03-${body(60)}-${body(20)}AA`,
  openrouter: `sk-or-v1-${body(64, '0123456789abcdef')}`,
  google: `AIza${body(35)}`,
  googleNew: `AQ.${body(20)}-${body(29)}`,
  // Anthropic's keys also come as sk-ant-<3 letters>-<4>-<90>.
  anthropicOther: `sk-ant-xyz-${body(4, 'q1w2')}-${body(90)}`,
  opencode: `oc_${body(2, 'xy')}_${body(12, 'abc123')}_${body(32)}`,
};

// A key in no known format: only redaction by value catches it.
export const ODD_KEY = `zen_${body(40)}`;
