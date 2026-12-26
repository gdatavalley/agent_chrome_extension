import { describe, it, expect } from 'vitest';
import { DEFAULT_TRIAL_MC, MemoryStore } from './store';

describe('balances in millicredits', () => {
  it('a new account starts with the trial: 10 credits', async () => {
    const store = new MemoryStore();
    const user = await store.createUser('a@b.c');
    expect(DEFAULT_TRIAL_MC).toBe(10_000);
    expect((await store.getBalance(user.id)).balanceMc).toBe(10_000);
  });

  it('the trial size is configurable', async () => {
    const store = new MemoryStore({ trialMc: 500_000 });
    const user = await store.createUser('a@b.c');
    expect((await store.getBalance(user.id)).balanceMc).toBe(500_000);
  });

  it('charges the exact cost, with no rounding to whole credits', async () => {
    const store = new MemoryStore();
    const user = await store.createUser('a@b.c');
    expect(await store.charge(user.id, 1_472)).toBe(8_528);
  });

  it('a call that costs more than the balance is still charged in full (no lost cost)', async () => {
    const store = new MemoryStore();
    const user = await store.createUser('a@b.c');
    expect(await store.charge(user.id, 12_345)).toBe(-2_345);
  });

  it('concurrent charges all land: nothing is lost to a race', async () => {
    const store = new MemoryStore({ trialMc: 500 });
    const user = await store.createUser('a@b.c');
    await Promise.all([store.charge(user.id, 200), store.charge(user.id, 200), store.charge(user.id, 200)]);
    expect((await store.getBalance(user.id)).balanceMc).toBe(-100);
  });

  it('refuses fractional or negative charges', async () => {
    const store = new MemoryStore();
    const user = await store.createUser('a@b.c');
    await expect(store.charge(user.id, 1.5)).rejects.toThrow();
    await expect(store.charge(user.id, -1)).rejects.toThrow();
  });

  it('a top-up pays off an overdraw first', async () => {
    const store = new MemoryStore();
    const user = await store.createUser('a@b.c');
    await store.charge(user.id, 12_000);
    const out = await store.topUp(user.id, 3_000_000, 'pay_1');
    expect(out).toEqual({ balanceMc: 2_998_000, applied: true });
  });

  it('a top-up is applied once per payment reference (webhook retries)', async () => {
    const store = new MemoryStore({ trialMc: 0 });
    const user = await store.createUser('a@b.c');
    expect(await store.topUp(user.id, 3_000_000, 'pay_1')).toEqual({ balanceMc: 3_000_000, applied: true });
    expect(await store.topUp(user.id, 3_000_000, 'pay_1')).toEqual({ balanceMc: 3_000_000, applied: false });
    expect(await store.topUp(user.id, 3_000_000, 'pay_2')).toEqual({ balanceMc: 6_000_000, applied: true });
    expect(store.ledgerRows.filter((r) => r.model.startsWith('topup:'))).toHaveLength(2);
  });
});
