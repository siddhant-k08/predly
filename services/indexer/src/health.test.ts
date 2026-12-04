import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { beatFail, beatOk, beatStart, resetBeats } from "@solpred/common";
import { createApi } from "./api";
import { openDb } from "./db";

const dir = mkdtempSync(path.join(tmpdir(), "solpred-indexer-health-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("the indexer's health reports a sync loop that keeps failing, and answers 503 once it has stopped starting", async () => {
  resetBeats();
  const now = 1_796_400_000_000;
  const app = await createApi(await openDb(`sqlite:${path.join(dir, "h.db")}`, "/"), { syncStuckSecs: 600, now: () => now });
  beatStart("sync", now - 2_000);
  beatOk("sync", now - 1_000);
  let res = await app.inject({ url: "/health" });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().work, { ok: true, problems: [] });

  for (let i = 0; i < 5; i++) beatFail("sync", new Error("Too many requests for a specific RPC call"), now - 500);
  res = await app.inject({ url: "/health" });
  assert.equal(res.statusCode, 200, "still syncing: no restart");
  assert.match(res.json().work.problems[0], /^loop sync failed 5 times in a row/);

  beatStart("sync", now - 601_000);
  res = await app.inject({ url: "/health" });
  assert.equal(res.statusCode, 503, "stuck: the supervisor restarts it");
  assert.equal(res.json().ok, false);
  assert.ok(res.json().work.problems.includes("sync last started 601s ago"));
  resetBeats();
});
