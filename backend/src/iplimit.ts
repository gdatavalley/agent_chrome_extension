// Per-address limit on the sign-in routes, which anyone can call. In memory,
// like ratelimit.ts, so it relies on the service running a single instance.
const HOUR_MS = 3600_000;
const MAX_TRACKED = 10_000;

export class IpLimiter {
  private windows = new Map<string, { count: number; resetAt: number }>();

  constructor(private max: number, private windowMs = HOUR_MS) {}

  /** Counts one attempt; false once the address is over its limit. */
  allow(address: string): boolean {
    const now = Date.now();
    const key = network(address);
    const w = this.windows.get(key);
    if (w && w.resetAt > now) {
      w.count += 1;
      return w.count <= this.max;
    }
    if (this.windows.size >= MAX_TRACKED) this.prune(now);
    this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
    return true;
  }

  private prune(now: number): void {
    for (const [key, w] of this.windows) if (w.resetAt <= now) this.windows.delete(key);
    // Still full of live windows: drop the oldest rather than grow without end.
    for (const key of this.windows.keys()) {
      if (this.windows.size < MAX_TRACKED) break;
      this.windows.delete(key);
    }
  }
}

/** One IPv6 customer holds a whole /64, so that is what gets counted. */
export function network(address: string): string {
  const ip = address.trim().toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) return mapped[1]!;
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.split('::');
  const left = head.split(':').filter(Boolean);
  const right = (tail ?? '').split(':').filter(Boolean);
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(gap).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/**
 * The caller's address behind Cloud Run. Google's front end appends the real
 * address, so only the last entry counts: anything before it was sent by the
 * caller. Null when there is no proxy (local development).
 */
export function clientAddress(forwardedFor: string | undefined): string | null {
  return forwardedFor?.split(',').at(-1)?.trim() || null;
}
