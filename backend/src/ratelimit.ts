// Windowed per-user quotas (spec §8.3): independent of the balance, plus a
// hard daily spend ceiling. These are blast-radius caps, not billing: the
// balance is the authoritative limit.
//
// In memory, so they hold per server instance. Production runs a single
// instance (max-instances 1); a second instance would need shared counters.
export interface QuotaConfig {
  requestsPerHour: number;
  requestsPerDay: number;
  /** Most a single user can spend in 24 hours, in millicredits. */
  dailyCeilingMc: number;
}

export const DEFAULT_QUOTA: QuotaConfig = {
  requestsPerHour: 500,
  requestsPerDay: 3000,
  dailyCeilingMc: 5_000_000, // 5,000 credits = $5 of model use per day
};

interface Window { count: number; resetAt: number }

const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

export class RateLimiter {
  private hourly = new Map<string, Window>();
  private daily = new Map<string, Window>();
  private dailySpend = new Map<string, { mc: number; resetAt: number }>();

  constructor(private config: QuotaConfig = DEFAULT_QUOTA) {}

  private bump(map: Map<string, Window>, key: string, windowMs: number): number {
    const now = Date.now();
    const w = map.get(key);
    if (!w || w.resetAt < now) {
      map.set(key, { count: 1, resetAt: now + windowMs });
      return 1;
    }
    w.count += 1;
    return w.count;
  }

  private spentToday(userId: string): number {
    const w = this.dailySpend.get(userId);
    return w && w.resetAt >= Date.now() ? w.mc : 0;
  }

  /** Call before forwarding a request. Refuses once any cap is reached. */
  checkRequest(userId: string): { allowed: boolean; reason?: string } {
    // The spend ceiling blocks; before, tripping it only wrote a warning.
    if (this.spentToday(userId) >= this.config.dailyCeilingMc) {
      return { allowed: false, reason: 'daily spend ceiling reached' };
    }
    if (this.bump(this.hourly, userId, HOUR_MS) > this.config.requestsPerHour) {
      return { allowed: false, reason: 'hourly request quota exceeded' };
    }
    if (this.bump(this.daily, userId, DAY_MS) > this.config.requestsPerDay) {
      return { allowed: false, reason: 'daily request quota exceeded' };
    }
    return { allowed: true };
  }

  /** Call after charging, with what the call cost. */
  recordSpend(userId: string, costMc: number): void {
    const now = Date.now();
    const w = this.dailySpend.get(userId);
    this.dailySpend.set(userId, !w || w.resetAt < now
      ? { mc: costMc, resetAt: now + DAY_MS }
      : { mc: w.mc + costMc, resetAt: w.resetAt });
  }
}
