import assert from "node:assert/strict";
import { test } from "node:test";
import { entryMarginReason, entryRequirement, type EntryMarginConfig, leverageForMarginBps, maxEntryLeverageBps, maxLeverageBpsAt, untilClose } from "./leverage";

const USD = 1_000_000n;
const close = 1_000_000;
const CURVE: EntryMarginConfig = {
  maxLeverageBps: 40_000,
  entryMarginBps: 2_500,
  marginSteps: [
    { withinSecs: 86_400, marginBps: 3_333 },
    { withinSecs: 3_600, marginBps: 5_000 },
    { withinSecs: 900, marginBps: 6_666 },
  ],
  oiMarginStartBps: 2_500,
  oiMarginAddonBps: 2_500,
  marketCapBps: 500,
  openFeeBps: 10,
};
const OFF: EntryMarginConfig = { ...CURVE, marginSteps: [], oiMarginAddonBps: 0 };

test("more than a day before the close: the protocol maximum", () => {
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 86_401), 40_000);
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 86_400), 40_000, "exactly a day out is not yet the first step");
});

test("the cap steps down as the close nears: 3x, then 2x in the last hour, then 1.5x", () => {
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 86_399), 30_003);
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 3_600), 30_003);
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 3_599), 20_000);
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 60 * 15), 20_000);
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 899), 15_001);
  assert.equal(maxLeverageBpsAt(CURVE, close, close - 3_599.5), 30_003);
});

test("a protocol maximum below the step is never raised", () => {
  assert.equal(maxLeverageBpsAt({ ...CURVE, maxLeverageBps: 15_000 }, close, close - 60), 15_000);
  assert.equal(Number(leverageForMarginBps(2_500n, 15_000)), 15_000);
});

test("with the curve off, the base rate applies to the last second", () => {
  assert.equal(maxLeverageBpsAt(OFF, close, close - 1), 40_000);
});

test("a custom curve", () => {
  const two = { ...CURVE, marginSteps: [{ withinSecs: 1_800, marginBps: 6_666 }] };
  assert.equal(maxLeverageBpsAt(two, close, close - 2_000), 40_000);
  assert.equal(maxLeverageBpsAt(two, close, close - 1_000), 15_001);
});

test("the add-on: the new position's own payout counts, as in the program's test", () => {
  const lp = 100_000n * USD;
  const far = close - 2 * 86_400;
  const at = (reserved: bigint) => ({ closeTs: close, reserved });
  const r4 = entryRequirement(CURVE, at(1_000n * USD), lp, far, 100n * USD, 40_000n, 500_000n);
  assert.deepEqual([r4.usedBps, r4.addonBps, r4.totalBps, r4.ok], [2_800n, 100n, 2_600n, false]);
  assert.equal(entryRequirement(CURVE, at(1_000n * USD), lp, far, 100n * USD, 35_000n, 500_000n).ok, true);
  const steps = [10_000n, 15_000n, 20_000n, 25_000n, 30_000n, 35_000n, 40_000n];
  assert.equal(maxEntryLeverageBps(steps, CURVE, at(1_000n * USD), lp, far, 100n * USD, 500_000n), 35_000n);
  assert.equal(maxEntryLeverageBps(steps, CURVE, at(3_350n * USD), lp, far, 100n * USD, 500_000n), 20_000n);
  assert.equal(maxEntryLeverageBps(steps, CURVE, at(0n), lp, far, 100n * USD, 500_000n), 40_000n);
});

test("the reason names the close and the cap in plain words", () => {
  const lp = 100_000n * USD;
  const r = entryRequirement(CURVE, { closeTs: close, reserved: 3_350n * USD }, lp, close - 2_220, 100n * USD, 20_000n, 500_000n);
  assert.equal(entryMarginReason(r, CURVE, close, close - 2_220), "the market closes in 37 min, and its exposure cap is 71% used");
  const calm = entryRequirement(CURVE, { closeTs: close, reserved: 0n }, lp, close - 2 * 86_400, 100n * USD, 40_000n, 500_000n);
  assert.equal(entryMarginReason(calm, CURVE, close, close - 2 * 86_400), "");
  assert.deepEqual([untilClose(close, close - 7_300), untilClose(close, close - 3 * 86_400)], ["2 h", "3 days"]);
});
