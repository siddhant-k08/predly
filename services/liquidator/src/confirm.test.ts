import assert from "node:assert/strict";
import { test } from "node:test";
import { LiquidationConfirmer } from "./confirm";

test("one thin-book snapshot does not liquidate", () => {
  const c = new LiquidationConfirmer(2);
  assert.equal(c.observe("p", 100, true), false);
  assert.equal(c.observe("p", 100, true), false);
  assert.equal(c.observe("p", 100, true), false);
  assert.equal(c.count("p"), 1);
});

test("two consecutive fresh snapshots liquidate", () => {
  const c = new LiquidationConfirmer(2);
  assert.equal(c.observe("p", 100, true), false);
  assert.equal(c.observe("p", 103, true), true);
});

test("a healthy or unusable snapshot in between starts the count again", () => {
  const c = new LiquidationConfirmer(2);
  assert.equal(c.observe("p", 100, true), false);
  assert.equal(c.observe("p", 103, false), false);
  assert.equal(c.observe("p", 106, true), false);
  assert.equal(c.observe("p", 109, true), true);
});

test("positions are tracked independently", () => {
  const c = new LiquidationConfirmer(2);
  c.observe("a", 100, true);
  assert.equal(c.observe("b", 103, true), false);
  assert.equal(c.observe("a", 103, true), true);
});

test("ticks = 1 liquidates on the first snapshot (the previous behaviour)", () => {
  const c = new LiquidationConfirmer(1);
  assert.equal(c.observe("p", 100, true), true);
});

test("retain forgets positions that are gone", () => {
  const c = new LiquidationConfirmer(2);
  c.observe("gone", 100, true);
  c.observe("open", 100, true);
  c.retain(new Set(["open"]));
  assert.equal(c.count("gone"), 0);
  assert.equal(c.count("open"), 1);
});

test("rejects a non-positive tick count", () => {
  assert.throws(() => new LiquidationConfirmer(0), /must be >= 1/);
});
