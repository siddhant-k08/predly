import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { address, getBase64Encoder, type Address, type ReadonlyUint8Array } from "@solana/kit";
import { poolSnapshot, tokenAmount } from "@solpred/sdk";
import { accountBatcher, sharedRead } from "./browser-reads";

const recorded = JSON.parse(readFileSync(new URL("./fixtures-pool-accounts.json", import.meta.url), "utf8")) as {
  slot: string;
  accounts: Record<"pool" | "lpMint" | "vault", string>;
  data: Record<"pool" | "lpMint" | "vault", string>;
  rpc: { lpSupply: string; vaultBalance: string };
};
const bytes = (base64: string) => getBase64Encoder().encode(base64);
const pool = address(recorded.accounts.pool);
const lpMint = address(recorded.accounts.lpMint);
const vault = address(recorded.accounts.vault);
const devnet = new Map<Address, ReadonlyUint8Array>([
  [pool, bytes(recorded.data.pool)],
  [lpMint, bytes(recorded.data.lpMint)],
  [vault, bytes(recorded.data.vault)],
]);

function recordedChain() {
  const reads: Address[][] = [];
  return {
    reads,
    read: async (accounts: Address[]) => {
      reads.push(accounts);
      return accounts.map((a) => devnet.get(a) ?? null);
    },
  };
}

function clock() {
  let t = 0;
  const waits: number[] = [];
  return {
    waits,
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
    wait: async (ms: number) => {
      waits.push(ms);
      t += ms;
    },
  };
}

test("the recorded pool accounts decode to the LP supply and vault balance the RPC reported for them", () => {
  const snap = poolSnapshot(bytes(recorded.data.pool), bytes(recorded.data.lpMint), bytes(recorded.data.vault), BigInt(recorded.slot));
  assert.equal(snap.lpSupply, BigInt(recorded.rpc.lpSupply));
  assert.equal(snap.vaultBalance, BigInt(recorded.rpc.vaultBalance));
  assert.equal(tokenAmount(bytes(recorded.data.vault)), BigInt(recorded.rpc.vaultBalance));
  assert.equal(snap.free, snap.lpAssets - snap.reserved);
  assert.equal(snap.slot, BigInt(recorded.slot));
});

test("wallets asking at the same moment share one read, and each gets its own accounts", async () => {
  const chain = recordedChain();
  const c = clock();
  const read = accountBatcher(chain.read, c.now, c.wait);
  const [first, second] = await Promise.all([read([vault, lpMint]), read([pool])]);
  assert.deepEqual(chain.reads, [[vault, lpMint, pool]]);
  assert.equal(tokenAmount(first[0]!), BigInt(recorded.rpc.vaultBalance));
  assert.deepEqual(first[1], bytes(recorded.data.lpMint));
  assert.deepEqual(second[0], bytes(recorded.data.pool));
});

test("an account is read again only after four seconds, or at once when the wallet asks for a fresh read", async () => {
  const chain = recordedChain();
  const c = clock();
  const read = accountBatcher(chain.read, c.now, c.wait);
  await read([vault]);
  c.advance(3_999);
  await read([vault]);
  assert.equal(chain.reads.length, 1);
  await read([vault], true);
  assert.equal(chain.reads.length, 2);
  c.advance(4_000);
  await read([vault]);
  assert.equal(chain.reads.length, 3);
});

test("reads are at least two seconds apart and hold at most the batch limit", async () => {
  const chain = recordedChain();
  const c = clock();
  const read = accountBatcher(chain.read, c.now, c.wait, { maxAgeMs: 4_000, gapMs: 2_000, batchMax: 2 });
  const rows = await read([pool, lpMint, vault]);
  assert.deepEqual(chain.reads, [[pool, lpMint], [vault]]);
  assert.deepEqual(c.waits, [0, 2_000]);
  assert.deepEqual(rows, [bytes(recorded.data.pool), bytes(recorded.data.lpMint), bytes(recorded.data.vault)]);
});

test("a refused read fails every wallet in it and is not reused", async () => {
  const chain = recordedChain();
  const c = clock();
  let refuse = true;
  const read = accountBatcher(async (accounts) => {
    if (refuse) throw new Error("HTTP error (429): Too Many Requests");
    return chain.read(accounts);
  }, c.now, c.wait);
  const waiting = [read([vault]), read([lpMint])];
  await assert.rejects(waiting[0]!, /429/);
  await assert.rejects(waiting[1]!, /429/);
  refuse = false;
  const [balance] = await read([vault]);
  assert.equal(tokenAmount(balance!), BigInt(recorded.rpc.vaultBalance));
  assert.deepEqual(chain.reads, [[vault]]);
});

test("every wallet shares one pool read, renewed four seconds after it completes, and a refusal is not retried per request", async () => {
  let t = 0;
  let reads = 0;
  let refuse = false;
  let finish!: () => void;
  const readPool = sharedRead(() => {
    reads++;
    if (refuse) return Promise.reject(new Error("HTTP error (429): Too Many Requests"));
    return new Promise<string>((resolve) => {
      finish = () => resolve(recorded.slot);
    });
  }, 4_000, () => t);
  const first = readPool();
  t += 5_000;
  const second = readPool();
  assert.equal(reads, 1);
  finish();
  assert.deepEqual(await Promise.all([first, second]), [recorded.slot, recorded.slot]);
  t += 3_999;
  await readPool();
  assert.equal(reads, 1);
  t += 1;
  refuse = true;
  await assert.rejects(readPool(), /429/);
  await assert.rejects(readPool(), /429/);
  assert.equal(reads, 2);
  t += 4_000;
  refuse = false;
  const third = readPool();
  finish();
  assert.equal(await third, recorded.slot);
  assert.equal(reads, 3);
});
