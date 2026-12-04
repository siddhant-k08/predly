import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createApi } from "./api";
import { openDb, type Db } from "./db";

type FixtureEvent = { signature: string; seq: number; slot: number; time: number | null; name: string; position: string; owner: string; market: string | null; data: Record<string, unknown> };
const devnetOwner = JSON.parse(readFileSync(new URL("./fixtures-owner-history.json", import.meta.url), "utf8")) as { owner: string; events: FixtureEvent[] };
const dir = mkdtempSync(path.join(tmpdir(), "solpred-cache-"));
after(() => rmSync(dir, { recursive: true, force: true }));

async function insert(db: Db, events: FixtureEvent[]) {
  for (const e of events) {
    await db.run(
      "insert into events(signature, seq, slot, block_time, name, position, owner, market, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [e.signature, e.seq, e.slot, e.time, e.name, e.position, e.owner, e.market, JSON.stringify(e.data)],
    );
  }
}

test("stats and pool history read every event once per change, not once per request", async () => {
  const db = await openDb(`sqlite:${path.join(dir, "c.db")}`, "/");
  const half = Math.floor(devnetOwner.events.length / 2);
  await insert(db, devnetOwner.events.slice(0, half));
  let scans = 0;
  const all = db.all.bind(db);
  db.all = (async (sql: string, params?: unknown[]) => {
    if (/^select \* from events( where name in| *$)/.test(sql.trim())) scans++;
    return all(sql, params);
  }) as Db["all"];
  const app = await createApi(db);
  const read = async (url: string) => (await app.inject({ url })).json() as unknown;

  const stats1 = await read("/api/stats");
  const pool1 = (await read("/api/pool/history")) as unknown[];
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(await read("/api/stats"), stats1);
    assert.deepEqual(await read("/api/pool/history"), pool1);
  }
  assert.equal(scans, 2, "one scan each for stats and pool history");

  await insert(db, devnetOwner.events.slice(half));
  const stats2 = (await read("/api/stats")) as { opens: number };
  const pool2 = (await read("/api/pool/history")) as unknown[];
  assert.equal(scans, 4, "new events: each is computed again");
  assert.ok(stats2.opens > (stats1 as { opens: number }).opens);
  assert.ok(pool2.length >= pool1.length);
});
