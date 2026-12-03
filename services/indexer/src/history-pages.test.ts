import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createApi } from "./api";
import { openDb, type Db } from "./db";

type FixtureEvent = { signature: string; seq: number; slot: number; time: number | null; name: string; position: string; owner: string; market: string | null; data: Record<string, unknown> };
const devnetOwner = JSON.parse(readFileSync(new URL("./fixtures-owner-history.json", import.meta.url), "utf8")) as { owner: string; events: FixtureEvent[] };
type Row = { position: string; lastSlot: number; status: string; openSignature?: string; closeSignature?: string; payout?: string };

const dir = mkdtempSync(path.join(tmpdir(), "solpred-history-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let n = 0;

async function insert(db: Db, events: FixtureEvent[]) {
  for (const e of events) {
    await db.run(
      "insert into events(signature, seq, slot, block_time, name, position, owner, market, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [e.signature, e.seq, e.slot, e.time, e.name, e.position, e.owner, e.market, JSON.stringify(e.data)],
    );
  }
}

const slots = [...new Set(devnetOwner.events.map((e) => e.slot))].sort((a, b) => a - b);
const split = slots[Math.floor(slots.length / 2)]!;
const seen = devnetOwner.events.filter((e) => e.slot <= split);
const lastSlotThen = new Map<string, number>();
for (const e of seen) lastSlotThen.set(e.position, Math.max(lastSlotThen.get(e.position) ?? 0, e.slot));
const expected = [...lastSlotThen.entries()].sort(([pa, sa], [pb, sb]) => sb - sa || (pb < pa ? -1 : pb > pa ? 1 : 0)).map(([p]) => p);

test("a devnet owner's history pages at every size without gaps or duplicates while newer activity arrives", async () => {
  assert.ok(new Set(lastSlotThen.values()).size < lastSlotThen.size, "the fixture holds two positions last touched in the same slot");
  for (let limit = 1; limit <= expected.length + 1; limit++) {
    const db = await openDb(`sqlite:${path.join(dir, `h${n++}.db`)}`, "/");
    await insert(db, seen);
    const app = await createApi(db);
    const url = (extra: string) => `/api/positions/history?owner=${devnetOwner.owner}&limit=${limit}${extra}`;
    const pages: Row[][] = [(await app.inject({ url: url("") })).json() as Row[]];
    const asOf = pages[0]![0]!.lastSlot;
    await insert(db, devnetOwner.events.filter((e) => e.slot > split));
    while (pages.at(-1)!.length === limit) {
      const last = pages.at(-1)!.at(-1)!;
      pages.push((await app.inject({ url: url(`&before=${last.lastSlot}:${last.position}&asOf=${asOf}`) })).json() as Row[]);
    }
    const rows = pages.flat();
    assert.deepEqual(rows.map((r) => r.position), expected, `limit ${limit}`);
    for (const r of rows) {
      assert.ok(r.openSignature, "each position keeps its opening");
      if (r.status !== "open") assert.ok(r.closeSignature && r.payout !== undefined, "and how it ended, as of the snapshot");
    }
    await app.close();
    await db.close();
  }
});

test("without a snapshot the first page shows the newest activity first", async () => {
  const db = await openDb(`sqlite:${path.join(dir, `h${n++}.db`)}`, "/");
  await insert(db, devnetOwner.events);
  const app = await createApi(db);
  const rows = (await app.inject({ url: `/api/positions/history?owner=${devnetOwner.owner}` })).json() as Row[];
  assert.equal(rows.length, new Set(devnetOwner.events.map((e) => e.position)).size);
  assert.deepEqual(rows.map((r) => r.lastSlot), [...rows.map((r) => r.lastSlot)].sort((a, b) => b - a));
  await app.close();
  await db.close();
});
