// Storage abstraction. Local dev and tests use the in-memory implementation;
// production gets a database-backed adapter with the same contract.
//
// Money is kept in whole MILLICREDITS (1 credit = 1000 mc = $0.001 of provider
// cost), so nothing is rounded between the meter and the balance.
export interface UserRow { id: string; email: string; createdAt: number }
export interface DeviceCodeRow {
  deviceCode: string; userCode: string; userId: string | null;
  status: 'pending' | 'confirmed' | 'consumed'; expiresAt: number; createdAt: number;
}
export interface BalanceRow { userId: string; balanceMc: number; plan: string }
export interface LedgerRow {
  userId: string; ts: number; model: string;
  promptTokens: number; cachedTokens: number; completionTokens: number;
  /** Charged millicredits; negative for a top-up. */
  costMc: number;
  /** True when the provider sent no usage and the charge is our estimate. */
  estimated?: boolean;
  latencyMs?: number; stepNumber?: number; fingerprint?: string;
}
export interface RefreshRow { id: string; userId: string; tokenHash: string; expiresAt: number }
export interface TopUpResult { balanceMc: number; applied: boolean }

export interface Store {
  createUser(email: string): Promise<UserRow>;
  getUser(id: string): Promise<UserRow | null>;
  createDeviceCode(userCode: string, ttlMs: number): Promise<DeviceCodeRow>;
  getDeviceCodeByUserCode(userCode: string): Promise<DeviceCodeRow | null>;
  getDeviceCode(deviceCode: string): Promise<DeviceCodeRow | null>;
  updateDeviceCode(deviceCode: string, patch: Partial<DeviceCodeRow>): Promise<void>;
  getBalance(userId: string): Promise<BalanceRow>;
  /**
   * Charge a call that has already happened. Always succeeds and may take the
   * balance below zero: the provider has billed us, so the cost is recorded,
   * not dropped. The proxy refuses the next call while the balance is <= 0,
   * and the next top-up pays the difference. Returns the new balance.
   */
  charge(userId: string, costMc: number): Promise<number>;
  /**
   * Add purchased credits. Idempotent per payment reference: a webhook that is
   * delivered twice credits once (applied=false on the repeat).
   */
  topUp(userId: string, amountMc: number, reference: string): Promise<TopUpResult>;
  addLedger(row: LedgerRow): Promise<void>;
  createRefreshToken(userId: string, tokenHash: string, ttlMs: number): Promise<RefreshRow>;
  consumeRefreshToken(tokenHash: string): Promise<RefreshRow | null>;
}

export interface MemoryStoreOptions {
  /** Free credits for a new account, in millicredits. */
  trialMc?: number;
}

/** New accounts start with 10 credits ($0.01 of model use, about one euro cent). */
export const DEFAULT_TRIAL_MC = 10_000;

// ----------------------------------------------------------- in-memory ---

export class MemoryStore implements Store {
  private users = new Map<string, UserRow>();
  private deviceCodes = new Map<string, DeviceCodeRow>();
  private balances = new Map<string, BalanceRow>();
  private ledger: LedgerRow[] = [];
  private refresh = new Map<string, RefreshRow>();
  private references = new Set<string>();
  private trialMc: number;

  constructor(options: MemoryStoreOptions = {}) {
    this.trialMc = options.trialMc ?? DEFAULT_TRIAL_MC;
  }

  async createUser(email: string): Promise<UserRow> {
    const existing = [...this.users.values()].find((u) => u.email === email);
    if (existing) return existing;
    const user: UserRow = { id: crypto.randomUUID(), email, createdAt: Date.now() };
    this.users.set(user.id, user);
    this.balances.set(user.id, { userId: user.id, balanceMc: this.trialMc, plan: 'trial' });
    return user;
  }

  async getUser(id: string): Promise<UserRow | null> {
    return this.users.get(id) ?? null;
  }

  async createDeviceCode(userCode: string, ttlMs: number): Promise<DeviceCodeRow> {
    const row: DeviceCodeRow = {
      deviceCode: crypto.randomUUID(), userCode, userId: null,
      status: 'pending', expiresAt: Date.now() + ttlMs, createdAt: Date.now(),
    };
    this.deviceCodes.set(row.deviceCode, row);
    return row;
  }

  async getDeviceCodeByUserCode(userCode: string): Promise<DeviceCodeRow | null> {
    return [...this.deviceCodes.values()].find((c) => c.userCode === userCode) ?? null;
  }

  async getDeviceCode(deviceCode: string): Promise<DeviceCodeRow | null> {
    return this.deviceCodes.get(deviceCode) ?? null;
  }

  async updateDeviceCode(deviceCode: string, patch: Partial<DeviceCodeRow>): Promise<void> {
    const row = this.deviceCodes.get(deviceCode);
    if (row) this.deviceCodes.set(deviceCode, { ...row, ...patch });
  }

  async getBalance(userId: string): Promise<BalanceRow> {
    const row = this.balances.get(userId);
    return row ? { ...row } : { userId, balanceMc: 0, plan: 'trial' };
  }

  async charge(userId: string, costMc: number): Promise<number> {
    if (!Number.isInteger(costMc) || costMc < 0) throw new Error(`invalid charge ${costMc}`);
    const row = this.balances.get(userId) ?? { userId, balanceMc: 0, plan: 'trial' };
    row.balanceMc -= costMc;
    this.balances.set(userId, row);
    return row.balanceMc;
  }

  async topUp(userId: string, amountMc: number, reference: string): Promise<TopUpResult> {
    if (!Number.isInteger(amountMc)) throw new Error(`invalid top-up ${amountMc}`);
    const row = this.balances.get(userId) ?? { userId, balanceMc: 0, plan: 'trial' };
    // Check and record the reference in the same step as the credit.
    if (this.references.has(reference)) return { balanceMc: row.balanceMc, applied: false };
    this.references.add(reference);
    row.balanceMc += amountMc;
    this.balances.set(userId, row);
    this.ledger.push({
      userId, ts: Date.now(), model: `topup:${reference}`,
      promptTokens: 0, cachedTokens: 0, completionTokens: 0, costMc: -amountMc,
    });
    return { balanceMc: row.balanceMc, applied: true };
  }

  async addLedger(row: LedgerRow): Promise<void> {
    this.ledger.push(row);
  }

  async createRefreshToken(userId: string, tokenHash: string, ttlMs: number): Promise<RefreshRow> {
    const row: RefreshRow = {
      id: crypto.randomUUID(), userId, tokenHash, expiresAt: Date.now() + ttlMs,
    };
    this.refresh.set(tokenHash, row);
    return row;
  }

  // Rotation: consuming a token deletes it — a presented old token is invalid.
  async consumeRefreshToken(tokenHash: string): Promise<RefreshRow | null> {
    const row = this.refresh.get(tokenHash) ?? null;
    if (row) this.refresh.delete(tokenHash);
    return row && row.expiresAt > Date.now() ? row : null;
  }

  // Test introspection (not part of the interface contract).
  get ledgerRows(): readonly LedgerRow[] { return this.ledger; }
}
