import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { Logger } from "@solpred/common";
import { VAULT_PROGRAM_ADDRESS, type SolanaRpc } from "@solpred/sdk";
import { createApi } from "./api";
import { openDb, type Db } from "./db";
import { Ingestor, ORDER_RETRY_MS } from "./ingest";

type FixtureEvent = { signature: string; name: string; time: number | null; position: string | null; owner: string | null; market: string | null; data: Record<string, unknown> };
const devnetSlot = JSON.parse(readFileSync(new URL("./fixtures-slot-529043144.json", import.meta.url), "utf8")) as {
  slot: number;
  blockSignatures: string[];
  events: FixtureEvent[];
};

const dir = mkdtempSync(path.join(tmpdir(), "solpred-order-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;
const quiet: Logger = { info() {}, warn() {}, error() {}, debug() {} } as unknown as Logger;
const blockOrder = (s: string) => devnetSlot.blockSignatures.indexOf(s);

function rpcServing(block: () => { signatures: string[] } | null): SolanaRpc {
  return { getBlock: () => ({ send: async () => block() }) } as unknown as SolanaRpc;
}

async function indexedFirstOneLast(): Promise<{ db: Db; inBlockOrder: string[] }> {
  const db = await openDb(`sqlite:${path.join(dir, `o${n++}.db`)}`, "/");
  const inBlockOrder = [...new Set(devnetSlot.events.map((e) => e.signature))].sort((a, b) => blockOrder(a) - blockOrder(b));
  const arrival = [...inBlockOrder.slice(1), inBlockOrder[0]!];
  for (const signature of arrival) {
    const evs = devnetSlot.events.filter((e) => e.signature === signature).sort((a, b) => Number(b.name === "SnapshotPushed") - Number(a.name === "SnapshotPushed"));
    for (const [seq, e] of evs.entries()) {
      await db.run(
        "insert into events(signature, seq, slot, block_time, name, position, owner, market, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [e.signature, seq, devnetSlot.slot, e.time, e.name, e.position, e.owner, e.market, JSON.stringify(e.data)],
      );
    }
  }
  return { db, inBlockOrder };
}

const lastStateAfter = (signature: string) => String(devnetSlot.events.find((e) => e.signature === signature && e.name === "PositionLiquidated")!.data.poolLpAssets);

test("three liquidations in one devnet block replay in block order even when the first was indexed last", async () => {
  const { db, inBlockOrder } = await indexedFirstOneLast();
  const app = await createApi(db);

  const before = (await app.inject({ url: "/api/pool/history" })).json() as { lpAssets: string; ordered: boolean }[];
  assert.ok(before.every((p) => !p.ordered), "with the block order unknown, every point in that slot says so");

  const ingestor = new Ingestor(rpcServing(() => ({ signatures: devnetSlot.blockSignatures })), db, VAULT_PROGRAM_ADDRESS, quiet, 1, 0);
  assert.equal(await ingestor.orderSlot(BigInt(devnetSlot.slot)), true);

  const points = (await app.inject({ url: "/api/pool/history" })).json() as { lpAssets: string; ordered: boolean }[];
  assert.deepEqual(points.map((p) => p.lpAssets), inBlockOrder.map(lastStateAfter));
  assert.equal(points.at(-1)!.lpAssets, "200952362728", "the slot ends on the state after the block's last liquidation");
  assert.ok(points.every((p) => p.ordered));

  const latest = (await app.inject({ url: "/api/events?limit=10" })).json() as { signature: string; name: string }[];
  assert.deepEqual(
    latest.map((e) => `${e.signature.slice(0, 8)} ${e.name}`),
    [...inBlockOrder].reverse().flatMap((s) => [`${s.slice(0, 8)} PositionLiquidated`, `${s.slice(0, 8)} SnapshotPushed`]),
    "newest first keeps each transaction's events together",
  );
});

test("an unreadable block leaves the slot marked unordered and is tried again later", async () => {
  const { db } = await indexedFirstOneLast();
  let available = false;
  const ingestor = new Ingestor(rpcServing(() => (available ? { signatures: devnetSlot.blockSignatures } : null)), db, VAULT_PROGRAM_ADDRESS, quiet, 1, 0);
  const t0 = 1_000_000;
  assert.equal(await ingestor.orderSlot(BigInt(devnetSlot.slot), t0), false);
  available = true;
  assert.equal(await ingestor.orderBacklog(t0 + 1), 0, "not retried before the wait is over");
  assert.equal(await ingestor.orderBacklog(t0 + ORDER_RETRY_MS + 1), 1);
  const points = (await (await createApi(db)).inject({ url: "/api/pool/history" })).json() as { ordered: boolean }[];
  assert.ok(points.every((p) => p.ordered));
});
