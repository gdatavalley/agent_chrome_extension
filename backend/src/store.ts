// Storage abstraction. Local dev and tests use the in-memory implementation;
// production gets a database-backed adapter with the same contract.
//
// Money is kept in whole MILLICREDITS (1 credit = 1000 mc = $0.001 of provider
// cost), so nothing is rounded between the meter and the balance.
export interface UserRow { id: string; email: string; createdAt: number; firebaseUid?: string }
export interface DeviceCodeRow {
  deviceCode: string; userCode: string; userId: string | null;
  status: 'pending' | 'confirmed' | 'consumed'; expiresAt: number; createdAt: number;
}
export interface BalanceRow { userId: string; balanceMc: number; plan: string }
/** The lifetime licence for own-key use; `reference` is the payment that bought it. */
export interface Licence { reference: string; purchasedAt: number }
export interface AccountRow extends BalanceRow { licence: Licence | null; byokFreeRunUsed: boolean }
export interface PaymentRow {
  reference: string; userId: string; product: 'credits' | 'licence';
  /** Credits added, in millicredits; negative for a refund, 0 for a licence. */
  amountMc: number;
  createdAt: number;
  /** What was paid before tax, in the currency's minor units. A partial refund
   *  takes back the same share of the credits. */
  paidMinor?: number;
}
/** What lets an own-key run start: the licence, the one free run, or nothing. */
export type OwnKeyRun = 'licence' | 'free_run' | 'refused';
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
  /** Idempotent by email: a second call returns the same account, with no new trial. */
  createUser(email: string, firebaseUid?: string): Promise<UserRow>;
  getUser(id: string): Promise<UserRow | null>;
  createDeviceCode(userCode: string, ttlMs: number): Promise<DeviceCodeRow>;
  getDeviceCodeByUserCode(userCode: string): Promise<DeviceCodeRow | null>;
  getDeviceCode(deviceCode: string): Promise<DeviceCodeRow | null>;
  updateDeviceCode(deviceCode: string, patch: Partial<DeviceCodeRow>): Promise<void>;
  getBalance(userId: string): Promise<BalanceRow>;
  /** The balance plus what the account may do with its own key. */
  getAccount(userId: string): Promise<AccountRow>;
  setPlan(userId: string, plan: string): Promise<void>;
  /**
   * Charge a call that has already happened. Always succeeds and may take the
   * balance below zero: the provider has billed us, so the cost is recorded,
   * not dropped. The proxy refuses the next call while the balance is <= 0,
   * and the next top-up pays the difference. Returns the new balance, or null
   * when the account has been deleted in the meantime: nothing is recorded then.
   */
  charge(userId: string, costMc: number): Promise<number | null>;
  /**
   * Add purchased credits. Idempotent per payment reference: a webhook that is
   * delivered twice credits once (applied=false on the repeat). A refund is a
   * negative amount under its own reference, and may take the balance below zero.
   * Throws for an account that isn't there, and records nothing.
   */
  topUp(userId: string, amountMc: number, reference: string, paidMinor?: number): Promise<TopUpResult>;
  getPayment(reference: string): Promise<PaymentRow | null>;
  /** Idempotent per payment reference, so a replay can't undo a refund. Throws
   *  for an account that isn't there, like topUp. */
  grantLicence(userId: string, reference: string, paidMinor?: number): Promise<{ applied: boolean }>;
  /** Clears the licence only if `reference` is the payment that bought it. */
  revokeLicence(userId: string, reference: string): Promise<void>;
  /** Allow an own-key run, using up the free run if there is no licence. */
  claimOwnKeyRun(userId: string): Promise<OwnKeyRun>;
  addLedger(row: LedgerRow): Promise<void>;
  createRefreshToken(userId: string, tokenHash: string, ttlMs: number): Promise<RefreshRow>;
  consumeRefreshToken(tokenHash: string): Promise<RefreshRow | null>;
  /**
   * Erases the account and every record that names it: sign-in codes, sessions,
   * payments, the ledger. Credits and licence go with it. Safe to repeat, and
   * nothing above brings a deleted account back.
   */
  deleteUser(userId: string): Promise<void>;
}

export const noAccount = (): Error => new Error('no such account');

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
  private payments = new Map<string, PaymentRow>();
  private licences = new Map<string, Licence>();
  private freeRunsUsed = new Set<string>();
  private trialMc: number;

  constructor(options: MemoryStoreOptions = {}) {
    this.trialMc = options.trialMc ?? DEFAULT_TRIAL_MC;
  }

  async createUser(email: string, firebaseUid?: string): Promise<UserRow> {
    const existing = [...this.users.values()].find((u) => u.email === email);
    if (existing) {
      if (firebaseUid) existing.firebaseUid = firebaseUid;
      return existing;
    }
    const user: UserRow = {
      id: crypto.randomUUID(), email, createdAt: Date.now(), ...(firebaseUid ? { firebaseUid } : {}),
    };
    this.users.set(user.id, user);
    this.balances.set(user.id, { userId: user.id, balanceMc: this.trialMc, plan: 'trial' });
    return user;
  }

  async getUser(id: string): Promise<UserRow | null> {
    return this.users.get(id) ?? null;
  }

  async createDeviceCode(userCode: string, ttlMs: number): Promise<DeviceCodeRow> {
    const now = Date.now();
    const row: DeviceCodeRow = {
      deviceCode: crypto.randomUUID(), userCode, userId: null,
      status: 'pending', expiresAt: now + ttlMs, createdAt: now,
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

  async getAccount(userId: string): Promise<AccountRow> {
    return {
      ...(await this.getBalance(userId)),
      licence: this.licences.get(userId) ?? null,
      byokFreeRunUsed: !this.users.has(userId) || this.freeRunsUsed.has(userId),
    };
  }

  async setPlan(userId: string, plan: string): Promise<void> {
    const row = this.balances.get(userId);
    if (row) row.plan = plan;
  }

  async charge(userId: string, costMc: number): Promise<number | null> {
    if (!Number.isInteger(costMc) || costMc < 0) throw new Error(`invalid charge ${costMc}`);
    const row = this.balances.get(userId);
    if (!row) return null;
    row.balanceMc -= costMc;
    return row.balanceMc;
  }

  async topUp(userId: string, amountMc: number, reference: string, paidMinor?: number): Promise<TopUpResult> {
    if (!Number.isInteger(amountMc)) throw new Error(`invalid top-up ${amountMc}`);
    const row = this.balances.get(userId);
    if (!row) throw noAccount();
    // Check and record the reference in the same step as the credit.
    if (this.payments.has(reference)) return { balanceMc: row.balanceMc, applied: false };
    this.payments.set(reference, {
      reference, userId, product: 'credits', amountMc, createdAt: Date.now(),
      ...(paidMinor === undefined ? {} : { paidMinor }),
    });
    row.balanceMc += amountMc;
    this.ledger.push({
      userId, ts: Date.now(), model: `topup:${reference}`,
      promptTokens: 0, cachedTokens: 0, completionTokens: 0, costMc: -amountMc,
    });
    return { balanceMc: row.balanceMc, applied: true };
  }

  async getPayment(reference: string): Promise<PaymentRow | null> {
    return this.payments.get(reference) ?? null;
  }

  async grantLicence(userId: string, reference: string, paidMinor?: number): Promise<{ applied: boolean }> {
    if (!this.users.has(userId)) throw noAccount();
    if (this.payments.has(reference)) return { applied: false };
    const now = Date.now();
    this.payments.set(reference, {
      reference, userId, product: 'licence', amountMc: 0, createdAt: now,
      ...(paidMinor === undefined ? {} : { paidMinor }),
    });
    // Bought twice by mistake: the first one stays, so refunding the second
    // doesn't take the licence away.
    if (!this.licences.has(userId)) this.licences.set(userId, { reference, purchasedAt: now });
    return { applied: true };
  }

  async revokeLicence(userId: string, reference: string): Promise<void> {
    if (this.licences.get(userId)?.reference === reference) this.licences.delete(userId);
  }

  async claimOwnKeyRun(userId: string): Promise<OwnKeyRun> {
    if (this.licences.has(userId)) return 'licence';
    if (!this.users.has(userId) || this.freeRunsUsed.has(userId)) return 'refused';
    this.freeRunsUsed.add(userId);
    return 'free_run';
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

  async deleteUser(userId: string): Promise<void> {
    for (const rows of [this.deviceCodes, this.refresh, this.payments] as Map<string, { userId: string | null }>[]) {
      for (const [id, row] of rows) if (row.userId === userId) rows.delete(id);
    }
    this.ledger = this.ledger.filter((row) => row.userId !== userId);
    this.licences.delete(userId);
    this.freeRunsUsed.delete(userId);
    this.balances.delete(userId);
    this.users.delete(userId);
  }

  // Test introspection (not part of the interface contract).
  get ledgerRows(): readonly LedgerRow[] { return this.ledger; }
}
