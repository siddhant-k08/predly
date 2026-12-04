import assert from "node:assert/strict";
import { test } from "node:test";
import { retryAfterMs } from "@solpred/common";
import { BackfillQueue } from "./backfill";

const tooMany = (retryAfter?: number) => Object.assign(new Error("HTTP 429 candlesticks"), { status: 429, retryAfterMs: retryAfter });

test("Retry-After is read as seconds or as a date", () => {
  assert.equal(retryAfterMs("12"), 12_000);
  assert.equal(retryAfterMs("Fri, 04 Dec 2026 06:00:30 GMT", Date.parse("Fri, 04 Dec 2026 06:00:00 GMT")), 30_000);
  assert.equal(retryAfterMs(null), undefined);
  assert.equal(retryAfterMs("soon"), undefined);
});

test("a failed backfill stays queued and is tried again on the next pass until it succeeds", async () => {
  const q = new BackfillQueue(2, () => 0);
  q.add("market-a");
  q.add("market-b");
  let fails = 1;
  const done: string[] = [];
  const work = async (m: string) => {
    if (m === "market-b" && fails-- > 0) throw new Error("fetch failed");
    done.push(m);
  };
  await q.run(work);
  assert.deepEqual(q.waiting(), ["market-b"]);
  await q.run(work);
  assert.deepEqual(q.waiting(), []);
  assert.deepEqual(done.sort(), ["market-a", "market-b"]);
});

test("a 429 pauses every backfill for the time the source asks, then they resume", async () => {
  let clock = 1_000_000;
  const q = new BackfillQueue(1, () => clock);
  for (const m of ["m1", "m2", "m3"]) q.add(m);
  const tried: string[] = [];
  await q.run(async (m) => {
    tried.push(m);
    if (m === "m1") throw tooMany(30_000);
  });
  assert.deepEqual(tried, ["m1"], "nothing more is sent while the source asks to wait");
  assert.equal(q.pausedFor(), 30_000);
  clock += 29_999;
  await q.run(async (m) => void tried.push(m));
  assert.deepEqual(tried, ["m1"]);
  clock += 1;
  await q.run(async (m) => void tried.push(m));
  assert.deepEqual(q.waiting(), []);
  assert.deepEqual(tried, ["m1", "m1", "m2", "m3"]);
});

test("without Retry-After a 429 waits a minute, and a market no longer live leaves the queue", async () => {
  const q = new BackfillQueue(1, () => 0);
  q.add("m1");
  q.add("settled");
  await q.run(async () => {
    throw tooMany();
  });
  assert.equal(q.pausedFor(), 60_000);
  q.keepOnly(new Set(["m1"]));
  assert.deepEqual(q.waiting(), ["m1"]);
});
