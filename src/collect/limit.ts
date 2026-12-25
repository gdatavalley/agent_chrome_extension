// The General conversation limit. Every token a conversation sends and
// receives counts, cached ones included, so the limit errs on the cheap side.
export const WARN_AT = 0.8;

export interface ConversationUsage {
  used: number;
  limit: number;
  fraction: number; // 0–1, capped at 1
  warn: boolean; // at or past 80%
  over: boolean; // at or past the limit: the conversation is archived
}

export function conversationUsage(tokens: number | undefined, limit: number): ConversationUsage {
  const used = Math.max(0, tokens ?? 0);
  const safe = limit > 0 ? limit : 1;
  const fraction = Math.min(1, used / safe);
  return { used, limit, fraction, warn: fraction >= WARN_AT, over: used >= safe };
}

// 430000 → "430K", 1250000 → "1.3M", 950 → "950"
export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${trim((n / 1_000_000).toFixed(1))}M`;
  if (n >= 1_000) return `${trim((n / 1_000).toFixed(n >= 100_000 ? 0 : 1))}K`;
  return String(Math.round(n));
}

function trim(s: string): string {
  return s.endsWith('.0') ? s.slice(0, -2) : s;
}
