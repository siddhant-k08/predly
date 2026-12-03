import assert from "node:assert/strict";
import { test } from "node:test";
import { vaultMath } from "@solpred/sdk";
import { mayLiquidate, needsDeleverage, shouldCut } from "./deleverage";

const at = (marginIn: bigint, leverageBps: bigint, price: bigint) => {
  const o = vaultMath.openAmounts(marginIn, leverageBps, price, 10n);
  return { margin: o.margin, shares: o.shares, entryPrice: price, notional: o.notional, lastFeeTs: 0n };
};

test("a leveraged position needs the cut; a 1x one does not", () => {
  assert.equal(needsDeleverage(at(100_000_000n, 20_000n, 500_000n), 5n, 0n), true);
  assert.equal(needsDeleverage(at(100_000_000n, 15_000n, 500_000n), 5n, 0n), true);
});

test("1x is left alone: it is under its cost only by the open fee it already paid", () => {
  const p = at(100_000_000n, 10_000n, 500_000n);
  assert.ok(p.margin < vaultMath.mulDivCeil(p.shares, p.entryPrice, 1_000_000n), "0.1% under its cost");
  assert.equal(needsDeleverage(p, 5n, 0n), false);
  assert.equal(needsDeleverage(at(100_000_000n, 10_100n, 500_000n), 5n, 0n), true);
});

test("a position already cut to 1x (margin covers its cost) is left alone", () => {
  const p = at(100_000_000n, 20_000n, 500_000n);
  const d = vaultMath.deleverageAmounts(p.margin, p.shares, p.entryPrice, 550_000n, 0n, 1_000n, 3_000n);
  const cut = { ...p, margin: d.margin, shares: d.shares, notional: vaultMath.mulDivFloor(d.shares, p.entryPrice, 1_000_000n), lastFeeTs: 0n };
  assert.equal(needsDeleverage(cut, 5n, 0n), false);
});

test("holding fees owed count against the margin", () => {
  const p = at(100_000_000n, 20_000n, 500_000n);
  const d = vaultMath.deleverageAmounts(p.margin, p.shares, p.entryPrice, 500_000n, 0n, 1_000n, 3_000n);
  const cut = { ...p, margin: d.margin, shares: d.shares, notional: vaultMath.mulDivFloor(d.shares, p.entryPrice, 1_000_000n), lastFeeTs: 0n };
  assert.equal(needsDeleverage(cut, 5n, 30n * 86_400n), true);
});

test("a solvent leveraged position is cut; one with no equity left at the mark is liquidated instead", () => {
  const p = at(100_000_000n, 20_000n, 500_000n);
  assert.equal(shouldCut(p, 550_000n, 5n, 0n), true);
  assert.equal(shouldCut(p, 260_000n, 5n, 0n), true, "below maintenance but solvent: the cut keeps its equity");
  assert.equal(shouldCut(p, 240_000n, 5n, 0n), false, "insolvent");
  assert.equal(shouldCut(p, 0n, 5n, 0n), false);
  assert.equal(shouldCut(at(100_000_000n, 10_000n, 500_000n), 550_000n, 5n, 0n), false, "1x");
  assert.doesNotThrow(() => vaultMath.deleverageAmounts(p.margin, p.shares, p.entryPrice, 260_000n, 0n, 1_000n, 3_000n));
  assert.throws(() => vaultMath.deleverageAmounts(p.margin, p.shares, p.entryPrice, 240_000n, 0n, 1_000n, 3_000n), /PositionInsolvent/);
});

test("in reduce-only only an insolvent position is liquidated; elsewhere any due one is", () => {
  assert.equal(mayLiquidate("Active", 5_000_000n), true);
  assert.equal(mayLiquidate("ReduceOnly", 5_000_000n), false);
  assert.equal(mayLiquidate("ReduceOnly", 0n), true);
  assert.equal(mayLiquidate("ReduceOnly", -1n), true);
  assert.equal(mayLiquidate(undefined, 5_000_000n), true);
});
