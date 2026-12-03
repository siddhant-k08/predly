import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { Address } from "@solana/kit";
import type { Logger } from "@solpred/common";
import { getMarketSettledEventEncoder, VAULT_PROGRAM_ADDRESS, type SolanaRpc } from "@solpred/sdk";
import { createApi } from "./api";
import { openDb, type Db } from "./db";
import { Ingestor, nextRetryDelayMs, RETRY_MAX_MS } from "./ingest";

const dir = mkdtempSync(path.join(tmpdir(), "solpred-ingest-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const quiet: Logger = { info() {}, warn() {}, error() {}, debug() {} } as unknown as Logger;
let n = 0;
const freshDb = () => openDb(`sqlite:${path.join(dir, `i${n++}.db`)}`, "/");

const MARKETS: Record<string, Address> = {
  A: "11111111111111111111111111111111" as Address,
  B: "SysvarRent111111111111111111111111111111111" as Address,
  C: "SysvarC1ock11111111111111111111111111111111" as Address,
};

function logsFor(sig: string): string[] {
  const bytes = getMarketSettledEventEncoder().encode({ market: MARKETS[sig]!, ts: 1_700_000_000n });
  return [
    `Program ${VAULT_PROGRAM_ADDRESS} invoke [1]`,
    `Program data: ${Buffer.from(bytes).toString("base64")}`,
    `Program ${VAULT_PROGRAM_ADDRESS} success`,
  ];
}

function fakeRpc(signatures: string[], unreadable: (sig: string, call: number) => boolean) {
  const calls = new Map<string, number>();
  const versions: unknown[] = [];
  const rows = signatures.map((signature, i) => ({ signature, slot: BigInt(10 + i), err: null, blockTime: BigInt(1_700_000_000 + i) }));
  const rpc = {
    getSignaturesForAddress: (_a: unknown, cfg: { until?: string }) => ({
      send: async () => {
        const newestFirst = [...rows].reverse();
        const stop = cfg.until ? newestFirst.findIndex((r) => r.signature === cfg.until) : -1;
        return stop >= 0 ? newestFirst.slice(0, stop) : newestFirst;
      },
    }),
    getTransaction: (sig: string, cfg: { maxSupportedTransactionVersion?: unknown }) => ({
      send: async () => {
        versions.push(cfg.maxSupportedTransactionVersion);
        const call = (calls.get(sig) ?? 0) + 1;
        calls.set(sig, call);
        if (unreadable(sig, call)) return null;
        return { meta: { logMessages: logsFor(sig) } };
      },
    }),
  };
  return { rpc: rpc as unknown as SolanaRpc, calls, versions };
}

async function indexed(db: Db) {
  return (await db.all<{ signature: string }>("select signature from events order by slot")).map((r) => r.signature);
}

async function queued(db: Db) {
  return db.all<{ signature: string; attempts: number; next_try: number }>("select signature, attempts, next_try from missed");
}

test("a transaction the RPC can't return yet is queued, not skipped, and indexed once it can be read", async () => {
  const db = await freshDb();
  const { rpc } = fakeRpc(["A", "B", "C"], (sig, call) => sig === "B" && call <= 5);
  const ingestor = new Ingestor(rpc, db, VAULT_PROGRAM_ADDRESS, quiet, 5, 0);
  const t0 = 1_000_000;

  assert.equal(await ingestor.syncOnce(t0), 3);
  assert.deepEqual(await indexed(db), ["A", "C"]);
  assert.deepEqual((await queued(db)).map((q) => q.signature), ["B"]);
  const [cursor] = await db.all<{ last_signature: string }>("select last_signature from cursor where id = 1");
  assert.equal(cursor?.last_signature, "C");

  assert.equal(await ingestor.retryQueued(t0 + nextRetryDelayMs(1)), 1);
  assert.deepEqual(await indexed(db), ["A", "B", "C"]);
  assert.deepEqual(await queued(db), []);
});

test("a transaction that stays unreadable is retried with growing delays and never dropped", async () => {
  const db = await freshDb();
  const { rpc, calls } = fakeRpc(["A", "B"], (sig) => sig === "B");
  const ingestor = new Ingestor(rpc, db, VAULT_PROGRAM_ADDRESS, quiet, 5, 0);
  const t0 = 2_000_000;
  await ingestor.syncOnce(t0);
  assert.equal(calls.get("B"), 5);

  assert.equal(await ingestor.retryQueued(t0 + 1), 0);
  assert.equal(calls.get("B"), 5, "not retried before it is due");

  let now = t0;
  for (let attempt = 1; attempt <= 12; attempt++) {
    now += nextRetryDelayMs(attempt);
    await ingestor.retryQueued(now);
  }
  const [b] = await queued(db);
  assert.equal(b?.signature, "B");
  assert.equal(Number(b?.attempts), 13);
  assert.equal(Number(b?.next_try) - now, RETRY_MAX_MS, "the delay is capped");
  assert.deepEqual(await indexed(db), ["A"]);
});

test("health reports queued transactions, and calls it a problem once one waits too long", async () => {
  const db = await freshDb();
  const { rpc } = fakeRpc(["A"], () => true);
  const t0 = 3_000_000;
  await new Ingestor(rpc, db, VAULT_PROGRAM_ADDRESS, quiet, 1, 0).syncOnce(t0);

  const soon = await createApi(db, { queueAlertSecs: 300, now: () => t0 + 60_000 });
  const ok = (await soon.inject({ url: "/health" })).json() as { queued: { count: number; oldestSecs: number }; work: { ok: boolean } };
  assert.deepEqual(ok.queued, { count: 1, oldestSecs: 60 });
  assert.equal(ok.work.ok, true);

  const late = await createApi(db, { queueAlertSecs: 300, now: () => t0 + 301_000 });
  const bad = (await late.inject({ url: "/health" })).json() as { work: { ok: boolean; problems: string[] } };
  assert.equal(bad.work.ok, false);
  assert.match(bad.work.problems[0] ?? "", /1 transaction not indexed yet/);
});

test("retry delays double from 5 seconds up to 10 minutes", () => {
  assert.deepEqual([1, 2, 3, 4].map(nextRetryDelayMs), [5_000, 10_000, 20_000, 40_000]);
  assert.equal(nextRetryDelayMs(30), RETRY_MAX_MS);
});

test("transactions are requested up to version 1, so v1 transactions touching the vault are read", async () => {
  const db = await freshDb();
  const { rpc, versions } = fakeRpc(["A"], () => false);
  await new Ingestor(rpc, db, VAULT_PROGRAM_ADDRESS, quiet, 1, 0).syncOnce(4_000_000);
  assert.deepEqual(versions, [1]);
  assert.deepEqual(await indexed(db), ["A"]);
});
