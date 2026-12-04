import type { Address, ReadonlyUint8Array } from "@solana/kit";

export const POOL_REFRESH_MS = 4_000;
export const ACCOUNT_MAX_AGE_MS = 4_000;
export const ACCOUNT_BATCH_GAP_MS = 2_000;
export const ACCOUNT_BATCH_MAX = 100;
const KEEP_ACCOUNTS = 5_000;

export type PoolRows = { slot: string; pool: string; lpMint: string; vault: string | null };

export function sharedRead<T>(read: () => Promise<T>, refreshMs: number, now: () => number = Date.now): () => Promise<T> {
  let snapshot: Promise<T> | undefined;
  let refreshAfter = 0;
  return () => {
    if (!snapshot || now() >= refreshAfter) {
      refreshAfter = Infinity;
      snapshot = read().finally(() => {
        refreshAfter = now() + refreshMs;
      });
    }
    return snapshot;
  };
}

type Waiter = { resolve: (data: ReadonlyUint8Array | null) => void; reject: (err: unknown) => void };

export type AccountLimits = { maxAgeMs: number; gapMs: number; batchMax: number };

export function accountBatcher(
  read: (accounts: Address[]) => Promise<(ReadonlyUint8Array | null)[]>,
  now: () => number = Date.now,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  limits: AccountLimits = { maxAgeMs: ACCOUNT_MAX_AGE_MS, gapMs: ACCOUNT_BATCH_GAP_MS, batchMax: ACCOUNT_BATCH_MAX },
) {
  const recent = new Map<Address, { at: number; data: Promise<ReadonlyUint8Array | null> }>();
  const queued = new Map<Address, Waiter[]>();
  let draining = false;
  let lastBatchAt = Number.NEGATIVE_INFINITY;

  async function drain() {
    draining = true;
    try {
      while (queued.size > 0) {
        await wait(Math.max(0, lastBatchAt + limits.gapMs - now()));
        const batch = [...queued].slice(0, limits.batchMax);
        for (const [account] of batch) queued.delete(account);
        lastBatchAt = now();
        try {
          const data = await read(batch.map(([account]) => account));
          batch.forEach(([, waiters], i) => {
            for (const w of waiters) w.resolve(data[i] ?? null);
          });
        } catch (err) {
          for (const [, waiters] of batch) for (const w of waiters) w.reject(err);
        }
      }
    } finally {
      draining = false;
    }
  }

  function enqueue(account: Address): Promise<ReadonlyUint8Array | null> {
    return new Promise((resolve, reject) => {
      const waiters = queued.get(account);
      if (waiters) waiters.push({ resolve, reject });
      else queued.set(account, [{ resolve, reject }]);
      if (!draining) void drain();
    });
  }

  return (accounts: Address[], fresh = false): Promise<(ReadonlyUint8Array | null)[]> => {
    const at = now();
    if (recent.size > KEEP_ACCOUNTS) {
      for (const [account, entry] of recent) if (at - entry.at >= limits.maxAgeMs) recent.delete(account);
    }
    return Promise.all(
      accounts.map((account) => {
        const hit = recent.get(account);
        if (hit && !fresh && at - hit.at < limits.maxAgeMs) return hit.data;
        const entry = { at, data: enqueue(account) };
        recent.set(account, entry);
        entry.data.catch(() => {
          if (recent.get(account) === entry) recent.delete(account);
        });
        return entry.data;
      }),
    );
  };
}
