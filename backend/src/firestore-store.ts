// The production Store, on Firestore (Native mode). Same contract as
// MemoryStore; store.test.ts runs against both.
//
// Collections:
//   users/{id}                 account, balance, plan, licence, free own-key run
//   deviceCodes/{deviceCode}   sign-in codes          (TTL on expiresAt)
//   refreshTokens/{tokenHash}  hashed refresh tokens  (TTL on expiresAt)
//   payments/{reference}       one per payment or refund: what makes them idempotent
//   ledger/{auto}              metadata only (§8.4), never prompt content
//
// Dates are stored as Timestamps, which TTL policies need. TTL deletes up to a
// day late, so expiry is always checked here or in app.ts too.
import {
  FieldValue, Timestamp,
  type CollectionReference, type DocumentData, type DocumentSnapshot, type Firestore,
} from 'firebase-admin/firestore';
import {
  DEFAULT_TRIAL_MC, noAccount,
  type AccountRow, type BalanceRow, type DeviceCodeRow, type LedgerRow, type Licence,
  type MemoryStoreOptions, type OwnKeyRun, type PaymentRow, type RefreshRow, type Store,
  type TopUpResult, type UserRow,
} from './store.js';

const millis = (value: unknown): number => (value instanceof Timestamp ? value.toMillis() : 0);

/** Ids that reach us from outside may not be ids at all, and Firestore throws on
 *  some of them (a slash, a reserved name) instead of finding nothing. */
const isId = (id: unknown): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id) && !/^__.*__$/.test(id);

/** What Firestore answers when an update finds no document. */
const isNotFound = (err: unknown): boolean => (err as { code?: number }).code === 5;

/** The most writes Firestore takes in one batch. */
const BATCH = 500;

/** Firestore refuses `undefined`, so optional fields that aren't set are left out. */
function defined(fields: object): DocumentData {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
}

function toUser(id: string, d: DocumentData): UserRow {
  return {
    id, email: d.email, createdAt: millis(d.createdAt),
    ...(d.firebaseUid ? { firebaseUid: d.firebaseUid } : {}),
  };
}

function toAccount(snap: DocumentSnapshot): AccountRow {
  const d = snap.data();
  const licence: Licence | null = d?.licence
    ? { reference: d.licence.reference, purchasedAt: millis(d.licence.purchasedAt) }
    : null;
  return {
    userId: snap.id, balanceMc: d?.balanceMc ?? 0, plan: d?.plan ?? 'trial',
    licence, byokFreeRunUsed: d ? d.byokFreeRunUsed === true : true,
  };
}

function toDeviceCode(snap: DocumentSnapshot): DeviceCodeRow | null {
  const d = snap.data();
  if (!d) return null;
  return {
    deviceCode: snap.id, userCode: d.userCode, userId: d.userId ?? null, status: d.status,
    expiresAt: millis(d.expiresAt), createdAt: millis(d.createdAt),
  };
}

export class FirestoreStore implements Store {
  private users: CollectionReference;
  private deviceCodes: CollectionReference;
  private refreshTokens: CollectionReference;
  private payments: CollectionReference;
  private ledger: CollectionReference;
  private trialMc: number;

  constructor(private db: Firestore, options: MemoryStoreOptions = {}) {
    this.users = db.collection('users');
    this.deviceCodes = db.collection('deviceCodes');
    this.refreshTokens = db.collection('refreshTokens');
    this.payments = db.collection('payments');
    this.ledger = db.collection('ledger');
    this.trialMc = options.trialMc ?? DEFAULT_TRIAL_MC;
  }

  // Query and create in one transaction: two sign-ins at once can't open two
  // accounts (and two trials) for one email.
  async createUser(email: string, firebaseUid?: string): Promise<UserRow> {
    return this.db.runTransaction(async (tx) => {
      const existing = (await tx.get(this.users.where('email', '==', email).limit(1))).docs[0];
      if (existing) {
        if (!firebaseUid || existing.get('firebaseUid') === firebaseUid) return toUser(existing.id, existing.data());
        tx.update(existing.ref, { firebaseUid });
        return toUser(existing.id, { ...existing.data(), firebaseUid });
      }
      const ref = this.users.doc();
      const fields = {
        email, firebaseUid: firebaseUid ?? null, createdAt: Timestamp.now(),
        balanceMc: this.trialMc, plan: 'trial', licence: null, byokFreeRunUsed: false,
      };
      tx.create(ref, fields);
      return toUser(ref.id, fields);
    });
  }

  async getUser(id: string): Promise<UserRow | null> {
    if (!isId(id)) return null;
    const d = (await this.users.doc(id).get()).data();
    return d ? toUser(id, d) : null;
  }

  async createDeviceCode(userCode: string, ttlMs: number): Promise<DeviceCodeRow> {
    const now = Date.now();
    const row: DeviceCodeRow = {
      deviceCode: crypto.randomUUID(), userCode, userId: null,
      status: 'pending', expiresAt: now + ttlMs, createdAt: now,
    };
    await this.deviceCodes.doc(row.deviceCode).create({
      userCode, userId: null, status: row.status,
      expiresAt: Timestamp.fromMillis(row.expiresAt), createdAt: Timestamp.fromMillis(row.createdAt),
    });
    return row;
  }

  async getDeviceCodeByUserCode(userCode: string): Promise<DeviceCodeRow | null> {
    const found = (await this.deviceCodes.where('userCode', '==', userCode).limit(1).get()).docs[0];
    return found ? toDeviceCode(found) : null;
  }

  async getDeviceCode(deviceCode: string): Promise<DeviceCodeRow | null> {
    if (!isId(deviceCode)) return null;
    return toDeviceCode(await this.deviceCodes.doc(deviceCode).get());
  }

  async updateDeviceCode(deviceCode: string, patch: Partial<DeviceCodeRow>): Promise<void> {
    const { deviceCode: _id, expiresAt, createdAt, ...rest } = patch;
    await this.deviceCodes.doc(deviceCode).update(defined({
      ...rest,
      expiresAt: expiresAt === undefined ? undefined : Timestamp.fromMillis(expiresAt),
      createdAt: createdAt === undefined ? undefined : Timestamp.fromMillis(createdAt),
    }));
  }

  async getBalance(userId: string): Promise<BalanceRow> {
    const { balanceMc, plan } = await this.getAccount(userId);
    return { userId, balanceMc, plan };
  }

  async getAccount(userId: string): Promise<AccountRow> {
    return toAccount(await this.users.doc(userId).get());
  }

  async setPlan(userId: string, plan: string): Promise<void> {
    await this.users.doc(userId).update({ plan }).catch((err: unknown) => {
      if (!isNotFound(err)) throw err; // deleted in the meantime
    });
  }

  // One atomic increment, no transaction, so concurrent charges all land. An
  // update and not a merge: a merge would bring a deleted account back.
  async charge(userId: string, costMc: number): Promise<number | null> {
    if (!Number.isInteger(costMc) || costMc < 0) throw new Error(`invalid charge ${costMc}`);
    const ref = this.users.doc(userId);
    try {
      await ref.update({ balanceMc: FieldValue.increment(-costMc) });
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
    return (await ref.get()).get('balanceMc') ?? null;
  }

  // The transaction reads only the payment, never the user: reading the user
  // would make a top-up and the charges of a running agent wait for each other.
  async topUp(userId: string, amountMc: number, reference: string, paidMinor?: number): Promise<TopUpResult> {
    if (!Number.isInteger(amountMc)) throw new Error(`invalid top-up ${amountMc}`);
    const userRef = this.users.doc(userId);
    const paymentRef = this.payments.doc(reference);
    const applied = await this.db.runTransaction(async (tx) => {
      if ((await tx.get(paymentRef)).exists) return false;
      const now = Timestamp.now();
      tx.create(paymentRef, defined({ userId, product: 'credits', amountMc, createdAt: now, paidMinor }));
      // Fails the whole transaction when the account is gone.
      tx.update(userRef, { balanceMc: FieldValue.increment(amountMc) });
      tx.create(this.ledger.doc(), {
        userId, ts: now, model: `topup:${reference}`,
        promptTokens: 0, cachedTokens: 0, completionTokens: 0, costMc: -amountMc,
      });
      return true;
    });
    return { balanceMc: (await this.getBalance(userId)).balanceMc, applied };
  }

  async getPayment(reference: string): Promise<PaymentRow | null> {
    const d = (await this.payments.doc(reference).get()).data();
    if (!d) return null;
    return {
      reference, userId: d.userId, product: d.product, amountMc: d.amountMc, createdAt: millis(d.createdAt),
      ...(typeof d.paidMinor === 'number' ? { paidMinor: d.paidMinor } : {}),
    };
  }

  async grantLicence(userId: string, reference: string, paidMinor?: number): Promise<{ applied: boolean }> {
    const userRef = this.users.doc(userId);
    const paymentRef = this.payments.doc(reference);
    return this.db.runTransaction(async (tx) => {
      const [payment, user] = await tx.getAll(paymentRef, userRef);
      if (!user!.exists) throw noAccount();
      if (payment!.exists) return { applied: false };
      const now = Timestamp.now();
      tx.create(paymentRef, defined({ userId, product: 'licence', amountMc: 0, createdAt: now, paidMinor }));
      // Bought twice by mistake: the first one stays, so refunding the second
      // doesn't take the licence away.
      if (!user!.get('licence')) tx.update(userRef, { licence: { reference, purchasedAt: now } });
      return { applied: true };
    });
  }

  async revokeLicence(userId: string, reference: string): Promise<void> {
    const ref = this.users.doc(userId);
    await this.db.runTransaction(async (tx) => {
      const user = await tx.get(ref);
      if (user.get('licence')?.reference === reference) tx.update(ref, { licence: null });
    });
  }

  async claimOwnKeyRun(userId: string): Promise<OwnKeyRun> {
    const ref = this.users.doc(userId);
    return this.db.runTransaction(async (tx) => {
      const account = toAccount(await tx.get(ref));
      if (account.licence) return 'licence';
      if (account.byokFreeRunUsed) return 'refused';
      tx.update(ref, { byokFreeRunUsed: true });
      return 'free_run';
    });
  }

  async addLedger(row: LedgerRow): Promise<void> {
    await this.ledger.add(defined({ ...row, ts: Timestamp.fromMillis(row.ts) }));
  }

  async createRefreshToken(userId: string, tokenHash: string, ttlMs: number): Promise<RefreshRow> {
    const expiresAt = Date.now() + ttlMs;
    await this.refreshTokens.doc(tokenHash).create({ userId, expiresAt: Timestamp.fromMillis(expiresAt) });
    return { id: tokenHash, userId, tokenHash, expiresAt };
  }

  // Read and delete in one transaction: a token presented twice at once is
  // accepted once.
  async consumeRefreshToken(tokenHash: string): Promise<RefreshRow | null> {
    const ref = this.refreshTokens.doc(tokenHash);
    return this.db.runTransaction(async (tx) => {
      const d = (await tx.get(ref)).data();
      if (!d) return null;
      tx.delete(ref);
      const expiresAt = millis(d.expiresAt);
      return expiresAt > Date.now() ? { id: tokenHash, userId: d.userId, tokenHash, expiresAt } : null;
    });
  }

  // The account goes last, so a deletion that stops halfway can be asked for
  // again. The second sweep takes what a call still running wrote meanwhile.
  async deleteUser(userId: string): Promise<void> {
    await this.deleteRecords(userId);
    await this.users.doc(userId).delete();
    await this.deleteRecords(userId);
  }

  private async deleteRecords(userId: string): Promise<void> {
    await Promise.all([this.deviceCodes, this.refreshTokens, this.payments, this.ledger].map(async (collection) => {
      for (;;) {
        const { docs } = await collection.where('userId', '==', userId).select().limit(BATCH).get();
        if (docs.length > 0) {
          const batch = this.db.batch();
          for (const doc of docs) batch.delete(doc.ref);
          await batch.commit();
        }
        if (docs.length < BATCH) return;
      }
    }));
  }
}
