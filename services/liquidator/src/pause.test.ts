import assert from "node:assert/strict";
import { test } from "node:test";
import { LiquidationConfirmer } from "./confirm";
import { markFor, PauseLog, type MarkEntry } from "./pause";

const entry = (priceTs: number, extra: Partial<MarkEntry> = {}): MarkEntry => ({
  status: "Active",
  priceTs,
  yes: { mark: "400000", tradable: true },
  no: { mark: "580000", tradable: true },
  ...extra,
});

test("a fresh, tradable mark is usable", () => {
  assert.deepEqual(markFor(entry(1_000), 0, 20, 1_010), { kind: "usable", mark: 400_000n, priceTs: 1_000 });
  assert.deepEqual(markFor(entry(1_000), 1, 20, 1_010), { kind: "usable", mark: 580_000n, priceTs: 1_000 });
});

test("a price older than the limit pauses liquidations", () => {
  assert.deepEqual(markFor(entry(1_000), 0, 20, 1_021), { kind: "paused", reason: "price 21s old" });
});

test("the price service's own stale flag pauses liquidations even if the clock disagrees", () => {
  assert.deepEqual(markFor(entry(1_000, { stale: true }), 0, 20, 1_001), { kind: "paused", reason: "price 1s old" });
});

test("a market with no price at all is paused", () => {
  assert.deepEqual(markFor(undefined, 0, 20, 1_000), { kind: "paused", reason: "no price yet" });
});

test("a fresh but untradable side is skipped, not paused", () => {
  const e = entry(1_000, { no: { mark: null, tradable: false } });
  assert.deepEqual(markFor(e, 1, 20, 1_005), { kind: "untradable" });
});

test("each pause and resume is reported once", () => {
  const p = new PauseLog();
  assert.deepEqual(p.update("m", true, 0), { event: "paused" });
  assert.equal(p.update("m", true, 3_000), null);
  assert.equal(p.isPaused("m"), true);
  assert.deepEqual(p.update("m", false, 45_000), { event: "resumed", pausedForSecs: 45 });
  assert.equal(p.update("m", false, 48_000), null);
  assert.equal(p.isPaused("m"), false);
});

test("forgets markets with no open positions", () => {
  const p = new PauseLog();
  p.update("gone", true, 0);
  p.retain(new Set(["other"]));
  assert.equal(p.isPaused("gone"), false);
});

test("a pause between two liquidatable snapshots means two fresh snapshots are needed again", () => {
  const c = new LiquidationConfirmer(2);
  assert.equal(c.observe("pos", 100, true), false);
  const use = markFor(entry(100), 0, 20, 130);
  assert.equal(use.kind, "paused");
  assert.equal(c.observe("pos", 100, false), false);
  assert.equal(c.observe("pos", 133, true), false);
  assert.equal(c.observe("pos", 136, true), true);
});

test("losing the price service clears every streak", () => {
  const c = new LiquidationConfirmer(2);
  c.observe("a", 100, true);
  c.observe("b", 100, true);
  c.clear();
  assert.equal(c.count("a"), 0);
  assert.equal(c.observe("b", 103, true), false);
});

test("a market whose source has a result is paused, never priced at the result (P1-08)", () => {
  const resolved = entry(1_000, { source: { status: "resolved", result: 1 }, no: { mark: "999000", tradable: true } });
  assert.deepEqual(markFor(resolved, 1, 20, 1_001), { kind: "paused", reason: "source resolved" });
  assert.deepEqual(markFor(entry(1_000, { source: { status: "voided", result: null } }), 0, 20, 1_001), { kind: "paused", reason: "source voided" });
  assert.equal(markFor(entry(1_000, { source: { status: "closed", result: null } }), 0, 20, 1_001).kind, "usable");
});

test("a market paused for data rights is never priced, even with a fresh mark", () => {
  assert.deepEqual(markFor({ ...entry(1_000), paused: "rights pending" }, 0, 20, 1_010), { kind: "paused", reason: "data rights" });
  assert.deepEqual(markFor({ ...entry(1_000), paused: null }, 0, 20, 1_010), { kind: "usable", mark: 400_000n, priceTs: 1_000 });
});
