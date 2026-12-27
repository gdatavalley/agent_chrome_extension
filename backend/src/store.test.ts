// The Store contract. Every test runs on both stores: MemoryStore, and
// FirestoreStore on the emulator that vitest.config.ts starts. Run from the
// repo root there is no emulator, and the Firestore half is skipped.
import { describe, it, expect, afterAll } from 'vitest';
import { Firestore } from 'firebase-admin/firestore';
import { FirestoreStore } from './firestore-store';
import { DEFAULT_TRIAL_MC, MemoryStore, type LedgerRow, type MemoryStoreOptions, type Store } from './store';

interface Subject {
  store: Store;
  ledger(): Promise<LedgerRow[]>;
  /** Everything stored, as text, to check that nothing names a person any more. */
  dump(): Promise<string>;
}

const databases: Firestore[] = [];
afterAll(() => Promise.all(databases.map((db) => db.terminate())));

const memory = (options?: MemoryStoreOptions): Subject => {
  const store = new MemoryStore(options);
  const plain = (value: unknown): unknown => (value instanceof Map || value instanceof Set ? [...value] : value);
  return {
    store,
    ledger: async () => [...store.ledgerRows],
    dump: async () => JSON.stringify(Object.values(store).map(plain)),
  };
};

// Its own project per store, so tests never see each other's data.
const firestore = (options?: MemoryStoreOptions): Subject => {
  const db = new Firestore({ projectId: `demo-${crypto.randomUUID().slice(0, 18)}` });
  databases.push(db);
  return {
    store: new FirestoreStore(db, options),
    ledger: async () => (await db.collection('ledger').get()).docs
      .map((d) => ({ ...d.data(), ts: d.get('ts').toMillis() }) as LedgerRow),
    dump: async () => {
      const found = await Promise.all((await db.listCollections()).map((c) => c.get()));
      return JSON.stringify(found.flatMap((s) => s.docs.map((d) => [d.ref.path, d.data()])));
    },
  };
};

const stores = [
  { name: 'MemoryStore', open: memory, available: true },
  { name: 'FirestoreStore', open: firestore, available: Boolean(process.env.FIRESTORE_EMULATOR_HOST) },
];

for (const { name, open, available } of stores) {
  // Concurrent because each test has its own data, and the emulator takes
  // about 3 s to settle each of the deliberate conflicts below.
  describe.skipIf(!available).concurrent(name, { timeout: 20_000 }, () => {
    describe('balances in millicredits', () => {
      it('a new account starts with the trial: 10 credits', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        expect(DEFAULT_TRIAL_MC).toBe(10_000);
        expect(await store.getBalance(user.id)).toEqual({ userId: user.id, balanceMc: 10_000, plan: 'trial' });
      });

      it('the trial size is configurable', async () => {
        const { store } = open({ trialMc: 500_000 });
        const user = await store.createUser('a@b.c');
        expect((await store.getBalance(user.id)).balanceMc).toBe(500_000);
      });

      it('charges the exact cost, with no rounding to whole credits', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        expect(await store.charge(user.id, 1_472)).toBe(8_528);
      });

      it('a call that costs more than the balance is still charged in full (no lost cost)', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        expect(await store.charge(user.id, 12_345)).toBe(-2_345);
      });

      it('concurrent charges all land: nothing is lost to a race', async () => {
        const { store } = open({ trialMc: 500 });
        const user = await store.createUser('a@b.c');
        await Promise.all([store.charge(user.id, 200), store.charge(user.id, 200), store.charge(user.id, 200)]);
        expect((await store.getBalance(user.id)).balanceMc).toBe(-100);
      });

      it('refuses fractional or negative charges', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        await expect(store.charge(user.id, 1.5)).rejects.toThrow();
        await expect(store.charge(user.id, -1)).rejects.toThrow();
      });

      it('an unknown account has nothing', async () => {
        const { store } = open();
        expect(await store.getBalance('nobody')).toEqual({ userId: 'nobody', balanceMc: 0, plan: 'trial' });
        expect(await store.getUser('nobody')).toBeNull();
        expect(await store.claimOwnKeyRun('nobody')).toBe('refused');
      });
    });

    describe('payments', () => {
      it('a top-up pays off an overdraw first', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        await store.charge(user.id, 12_000);
        const out = await store.topUp(user.id, 3_000_000, 'pay_1');
        expect(out).toEqual({ balanceMc: 2_998_000, applied: true });
        expect((await store.getBalance(user.id)).balanceMc).toBe(2_998_000);
      });

      it('a top-up is applied once per payment reference (webhook retries)', async () => {
        const { store, ledger } = open({ trialMc: 0 });
        const user = await store.createUser('a@b.c');
        expect(await store.topUp(user.id, 3_000_000, 'pay_1')).toEqual({ balanceMc: 3_000_000, applied: true });
        expect(await store.topUp(user.id, 3_000_000, 'pay_1')).toEqual({ balanceMc: 3_000_000, applied: false });
        expect(await store.topUp(user.id, 3_000_000, 'pay_2')).toEqual({ balanceMc: 6_000_000, applied: true });
        expect((await ledger()).filter((r) => r.model.startsWith('topup:'))).toHaveLength(2);
      });

      it('the same payment delivered several times at once is applied once', async () => {
        const { store } = open({ trialMc: 0 });
        const user = await store.createUser('a@b.c');
        const out = await Promise.all([1, 2, 3].map(() => store.topUp(user.id, 3_000_000, 'pay_1')));
        expect(out.filter((r) => r.applied)).toHaveLength(1);
        expect((await store.getBalance(user.id)).balanceMc).toBe(3_000_000);
      });

      it('charges and top-ups at the same time all land', async () => {
        const { store } = open({ trialMc: 0 });
        const user = await store.createUser('a@b.c');
        await Promise.all([
          store.topUp(user.id, 1_000, 'pay_1'), store.charge(user.id, 10),
          store.topUp(user.id, 1_000, 'pay_2'), store.charge(user.id, 10),
        ]);
        expect((await store.getBalance(user.id)).balanceMc).toBe(1_980);
      });

      it('a refund takes credits back, below zero if they were spent', async () => {
        const { store } = open({ trialMc: 0 });
        const user = await store.createUser('a@b.c');
        await store.topUp(user.id, 3_000, 'pay_1');
        await store.charge(user.id, 2_000);
        expect(await store.topUp(user.id, -3_000, 'adj_1')).toEqual({ balanceMc: -2_000, applied: true });
        expect(await store.topUp(user.id, -3_000, 'adj_1')).toEqual({ balanceMc: -2_000, applied: false });
      });

      it('keeps what each payment was for', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        await store.topUp(user.id, 3_000_000, 'pay_1', 573);
        await store.grantLicence(user.id, 'pay_2');
        expect(await store.getPayment('pay_1')).toEqual({
          reference: 'pay_1', userId: user.id, product: 'credits', amountMc: 3_000_000,
          paidMinor: 573, createdAt: expect.any(Number),
        });
        expect(await store.getPayment('pay_2')).toEqual({
          reference: 'pay_2', userId: user.id, product: 'licence', amountMc: 0, createdAt: expect.any(Number),
        });
        expect(await store.getPayment('pay_3')).toBeNull();
      });

      it('sets the plan without touching the balance', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        await store.setPlan(user.id, 'credits');
        expect(await store.getBalance(user.id)).toEqual({ userId: user.id, balanceMc: 10_000, plan: 'credits' });
      });
    });

    describe('own-key runs', () => {
      it('a new account has one free run and no licence', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        expect(await store.getAccount(user.id)).toMatchObject({ licence: null, byokFreeRunUsed: false });
        expect(await store.claimOwnKeyRun(user.id)).toBe('free_run');
        expect((await store.getAccount(user.id)).byokFreeRunUsed).toBe(true);
        expect(await store.claimOwnKeyRun(user.id)).toBe('refused');
      });

      it('the free run is given once, even to runs started together', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        const out = await Promise.all([1, 2, 3].map(() => store.claimOwnKeyRun(user.id)));
        expect(out.sort()).toEqual(['free_run', 'refused', 'refused']);
      });

      it('a licence allows every run and leaves the free run unused', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        expect(await store.grantLicence(user.id, 'pay_1')).toEqual({ applied: true });
        expect(await store.claimOwnKeyRun(user.id)).toBe('licence');
        expect(await store.claimOwnKeyRun(user.id)).toBe('licence');
        expect(await store.getAccount(user.id)).toMatchObject({
          licence: { reference: 'pay_1', purchasedAt: expect.any(Number) }, byokFreeRunUsed: false,
        });
      });

      it('a refunded licence is gone, and replaying the purchase does not bring it back', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        await store.grantLicence(user.id, 'pay_1');
        await store.revokeLicence(user.id, 'pay_1');
        expect((await store.getAccount(user.id)).licence).toBeNull();
        expect(await store.grantLicence(user.id, 'pay_1')).toEqual({ applied: false });
        expect((await store.getAccount(user.id)).licence).toBeNull();
      });

      it('refunding a second licence bought by mistake keeps the first', async () => {
        const { store } = open();
        const user = await store.createUser('a@b.c');
        await store.grantLicence(user.id, 'pay_1');
        await store.grantLicence(user.id, 'pay_2');
        await store.revokeLicence(user.id, 'pay_2');
        expect((await store.getAccount(user.id)).licence?.reference).toBe('pay_1');
      });
    });

    describe('accounts and sign-in', () => {
      it('one account per email, with one trial', async () => {
        const { store } = open();
        const first = await store.createUser('a@b.c');
        await store.charge(first.id, 4_000);
        const again = await store.createUser('a@b.c', 'uid-1');
        expect(again.id).toBe(first.id);
        expect((await store.getBalance(first.id)).balanceMc).toBe(6_000);
        expect(await store.getUser(first.id)).toEqual({
          id: first.id, email: 'a@b.c', createdAt: first.createdAt, firebaseUid: 'uid-1',
        });
        expect((await store.createUser('d@e.f')).id).not.toBe(first.id);
      });

      it('signing in twice at once opens one account', async () => {
        const { store } = open();
        const users = await Promise.all([1, 2, 3].map(() => store.createUser('a@b.c', 'uid-1')));
        expect(new Set(users.map((u) => u.id)).size).toBe(1);
      });

      it('a device code is found by either code and keeps its updates', async () => {
        const { store } = open();
        const row = await store.createDeviceCode('ABCD-2345', 60_000);
        expect(row).toMatchObject({ userCode: 'ABCD-2345', userId: null, status: 'pending' });
        expect(row.expiresAt - row.createdAt).toBe(60_000);
        expect(await store.getDeviceCode(row.deviceCode)).toEqual(row);
        expect(await store.getDeviceCodeByUserCode('ABCD-2345')).toEqual(row);
        await store.updateDeviceCode(row.deviceCode, { status: 'confirmed', userId: 'u1' });
        expect(await store.getDeviceCode(row.deviceCode)).toEqual({ ...row, status: 'confirmed', userId: 'u1' });
        expect(await store.getDeviceCode('missing')).toBeNull();
        expect(await store.getDeviceCodeByUserCode('ZZZZ-9999')).toBeNull();
      });

      it('something that is not an id finds nothing', async () => {
        const { store } = open();
        for (const id of ['a/b', '..', '__x__', '', 'x'.repeat(2_000), 42 as unknown as string]) {
          expect(await store.getDeviceCode(id)).toBeNull();
          expect(await store.getUser(id)).toBeNull();
        }
      });

      it('a refresh token works once, even when presented twice at once', async () => {
        const { store } = open();
        await store.createRefreshToken('u1', 'hash-1', 60_000);
        const out = await Promise.all([store.consumeRefreshToken('hash-1'), store.consumeRefreshToken('hash-1')]);
        expect(out.filter(Boolean)).toEqual([expect.objectContaining({ userId: 'u1', tokenHash: 'hash-1' })]);
        expect(await store.consumeRefreshToken('hash-1')).toBeNull();
      });

      it('an expired refresh token is refused', async () => {
        const { store } = open();
        await store.createRefreshToken('u1', 'hash-1', -1);
        expect(await store.consumeRefreshToken('hash-1')).toBeNull();
      });
    });

    describe('deleting an account', () => {
      const call = (userId: string): LedgerRow => ({
        userId, ts: Date.now(), model: 'gpt-5.6-luna', promptTokens: 9, cachedTokens: 0, completionTokens: 6, costMc: 15,
      });
      // One of every record that names a person.
      const fill = async (store: Store, email: string, tag: string) => {
        const user = await store.createUser(email, `uid-${tag}`);
        const code = await store.createDeviceCode(`CODE-${tag}`, 60_000);
        await store.updateDeviceCode(code.deviceCode, { status: 'consumed', userId: user.id });
        await store.createRefreshToken(user.id, `hash-${tag}`, 60_000);
        await store.topUp(user.id, 3_000_000, `pay-${tag}`, 573);
        await store.grantLicence(user.id, `lic-${tag}`);
        await store.claimOwnKeyRun(user.id);
        await store.addLedger(call(user.id));
        return user;
      };

      it('leaves nothing of the person, and everyone else as they were', async () => {
        const { store, dump, ledger } = open();
        const ana = await fill(store, 'ana@example.com', 'ana');
        const ben = await fill(store, 'ben@example.com', 'ben');
        await store.deleteUser(ana.id);
        const left = await dump();
        expect(left).not.toContain(ana.id);
        expect(left).not.toMatch(/ana/);
        expect(await store.consumeRefreshToken('hash-ana')).toBeNull();
        expect(await store.getAccount(ana.id)).toMatchObject({ balanceMc: 0, licence: null, byokFreeRunUsed: true });

        expect(await store.getUser(ben.id)).toEqual(ben);
        expect(await store.getAccount(ben.id)).toMatchObject({ balanceMc: 3_010_000, licence: { reference: 'lic-ben' } });
        expect(await ledger()).toHaveLength(2);
        expect(await store.consumeRefreshToken('hash-ben')).toMatchObject({ userId: ben.id });
        // Asked for again, or for an account that never was.
        await store.deleteUser(ana.id);
        await store.deleteUser('nobody');
      });

      it('nothing that arrives late brings it back', async () => {
        const { store, dump } = open();
        const user = await store.createUser('a@b.c');
        await store.deleteUser(user.id);
        expect(await store.charge(user.id, 1_000)).toBeNull();
        await expect(store.topUp(user.id, 3_000_000, 'pay_1')).rejects.toThrow();
        await expect(store.grantLicence(user.id, 'pay_2')).rejects.toThrow();
        await expect(store.setPlan(user.id, 'credits')).resolves.toBeUndefined();
        await store.revokeLicence(user.id, 'pay_2');
        expect(await store.claimOwnKeyRun(user.id)).toBe('refused');
        expect(await dump()).not.toContain(user.id);
      });

      it('the same email can open a new account, which starts from scratch', async () => {
        const { store } = open();
        const old = await fill(store, 'ana@example.com', 'ana');
        await store.deleteUser(old.id);
        const user = await store.createUser('ana@example.com');
        expect(user.id).not.toBe(old.id);
        expect(await store.getAccount(user.id)).toMatchObject({ balanceMc: 10_000, plan: 'trial', licence: null, byokFreeRunUsed: false });
      });

      it('takes a long history with it', async () => {
        const { store, ledger } = open();
        const user = await store.createUser('a@b.c');
        await Promise.all(Array.from({ length: 1_010 }, () => store.addLedger(call(user.id))));
        await store.deleteUser(user.id);
        expect(await ledger()).toEqual([]);
      });
    });

    it('ledger rows are kept as written', async () => {
      const { store, ledger } = open();
      const row: LedgerRow = {
        userId: 'u1', ts: 1_766_000_000_123, model: 'gpt-5.6-luna',
        promptTokens: 9_000, cachedTokens: 2_000, completionTokens: 60, costMc: 1_512, latencyMs: undefined,
      };
      await store.addLedger(row);
      expect(await ledger()).toEqual([row]);
    });
  });
}
