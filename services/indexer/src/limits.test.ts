import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createApi, limitOf } from "./api";
import { openDb } from "./db";

type FixtureEvent = { signature: string; seq: number; slot: number; time: number | null; name: string; position: string; owner: string; market: string | null; data: Record<string, unknown> };
const devnetOwner = JSON.parse(readFileSync(new URL("./fixtures-owner-history.json", import.meta.url), "utf8")) as { owner: string; events: FixtureEvent[] };

const dir = mkdtempSync(path.join(tmpdir(), "solpred-limits-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("a limit is a whole number from 1, capped at the route's maximum; anything else means the default", () => {
  assert.equal(limitOf(undefined, 200, 2000), 200);
  for (const raw of ["abc", "2.5", "0", "-1", "", " 5", "1e3", "0x10", "NaN", "Infinity"]) assert.equal(limitOf(raw, 200, 2000), 200, JSON.stringify(raw));
  assert.equal(limitOf("3", 200, 2000), 3);
  assert.equal(limitOf("007", 200, 2000), 7);
  assert.equal(limitOf("5000", 200, 2000), 2000);
  assert.equal(limitOf("99999999999999999999", 200, 500), 500);
});

test("the event routes answer a malformed limit with the default page, not a server error", async () => {
  const db = await openDb(`sqlite:${path.join(dir, "limits.db")}`, "/");
  for (const e of devnetOwner.events) {
    await db.run(
      "insert into events(signature, seq, slot, block_time, name, position, owner, market, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [e.signature, e.seq, e.slot, e.time, e.name, e.position, e.owner, e.market, JSON.stringify(e.data)],
    );
  }
  const app = await createApi(db);
  const events = devnetOwner.events.length;
  const positions = new Set(devnetOwner.events.map((e) => e.position)).size;
  const routes = [
    { url: "/api/events?", all: Math.min(events, 200) },
    { url: "/api/trades?", all: Math.min(events, 100) },
    { url: `/api/positions/history?owner=${devnetOwner.owner}&`, all: Math.min(positions, 200) },
  ];
  for (const { url, all } of routes) {
    for (const bad of ["abc", "2.5", "0", "-1", "", "1e3"]) {
      const res = await app.inject({ url: `${url}limit=${bad}` });
      assert.equal(res.statusCode, 200, `${url}limit=${bad}`);
      assert.equal((res.json() as unknown[]).length, all, `${url}limit=${bad}`);
    }
    assert.equal(((await app.inject({ url: `${url}limit=5` })).json() as unknown[]).length, 5, `${url}limit=5`);
  }
});
