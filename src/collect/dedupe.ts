// Recognising repeats, and deciding when a collecting run has seen enough.
// Pure: the loop feeds it what the page script read and stores what it keeps.

// Query parameters that only track where a click came from. Two links that
// differ only by these point at the same item.
const TRACKING = /^(utm_[a-z]+|trk|trkinfo|ref|ref_src|refid|fbclid|gclid|dclid|mc_cid|mc_eid|igshid|si|lipi|src|source|feature)$/i;

// The form of a key that two sightings of the same item agree on.
export function normaliseKey(value: string): string {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) {
    try {
      const u = new URL(v);
      u.hash = '';
      for (const k of [...u.searchParams.keys()]) {
        if (TRACKING.test(k)) u.searchParams.delete(k);
      }
      u.searchParams.sort();
      if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
      return u.toString();
    } catch {
      // not a URL after all: fall through to text
    }
  }
  return v.replace(/\s+/g, ' ').toLowerCase();
}

// FNV-1a over every value, for tables with no column that identifies an item.
export function hashValues(values: Record<string, string>): string {
  let h = 0x811c9dc5;
  const text = Object.keys(values).sort().map((k) => `${k}=${normaliseKey(values[k] ?? '')}`).join('\u0001');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `h:${h.toString(16).padStart(8, '0')}`;
}

export function rowKey(values: Record<string, string>, keyField: string | null): string {
  const k = keyField ? values[keyField] : undefined;
  return k && k.trim() ? normaliseKey(k) : hashValues(values);
}

export interface CollectLimits {
  maxNew: number; // new rows per run
  knownStreak: number; // this many already-saved items in a row ends the run
  idleRounds: number; // this many scrolls that found nothing new end the run
  timeMs: number;
}

export const DEFAULT_COLLECT_LIMITS: CollectLimits = {
  maxNew: 50,
  // 3, not 1: a pinned post sits above the new ones and is always known.
  knownStreak: 3,
  idleRounds: 2,
  timeMs: 30_000,
};

export type StopReason = 'known' | 'cap' | 'idle' | 'time';

export interface CollectedRow {
  key: string;
  values: Record<string, string>;
}

// Fill in values a first sighting lacked (an image that hadn't loaded yet).
function fillIn(into: Record<string, string>, from: Record<string, string>): boolean {
  let changed = false;
  for (const [k, v] of Object.entries(from)) {
    if (v && !into[k]) {
      into[k] = v;
      changed = true;
    }
  }
  return changed;
}

export class RowCollector {
  private fresh = new Map<string, CollectedRow>();
  private seen = new Set<string>(); // every item read this run, new or not
  private idle = 0;
  private reason: StopReason | null = null;

  constructor(
    private known: ReadonlySet<string>, // keys saved by earlier runs
    private keyField: string | null,
    private limits: CollectLimits = DEFAULT_COLLECT_LIMITS,
    private started: number = Date.now(),
  ) {}

  // One round: every item the page shows right now, in page order.
  add(rows: Array<Record<string, string>>, now: number = Date.now()): { added: number; updated: number } {
    let added = 0;
    let updated = 0;
    let streak = 0;
    for (const values of rows) {
      if (this.reason) break;
      const key = rowKey(values, this.keyField);
      this.seen.add(key);
      if (this.known.has(key)) {
        if (++streak >= this.limits.knownStreak) this.reason = 'known';
        continue;
      }
      streak = 0;
      const seen = this.fresh.get(key);
      if (seen) {
        if (fillIn(seen.values, values)) updated++;
        continue;
      }
      if (this.fresh.size >= this.limits.maxNew) {
        this.reason = 'cap';
        break;
      }
      this.fresh.set(key, { key, values: { ...values } });
      added++;
    }
    if (!this.reason) {
      this.idle = added > 0 ? 0 : this.idle + 1;
      if (this.fresh.size >= this.limits.maxNew) this.reason = 'cap';
      else if (this.idle >= this.limits.idleRounds) this.reason = 'idle';
      else if (now - this.started >= this.limits.timeMs) this.reason = 'time';
    }
    return { added, updated };
  }

  get stopped(): StopReason | null {
    return this.reason;
  }

  // Distinct items read this run, already saved or not.
  get found(): number {
    return this.seen.size;
  }

  // New rows, in the order they were first seen on the page.
  rows(): CollectedRow[] {
    return [...this.fresh.values()];
  }
}
