import assert from "node:assert/strict";
import { test } from "node:test";
import { MarketStatus } from "@solpred/sdk";
import { earlierReduceOnly, freezeMode, needsSettlement, needsSync, pausedAction, secondsPastSettlingWindow, syncAction } from "./plan";

test("only trading or closed markets are checked against the source", () => {
  assert.equal(needsSync(MarketStatus.Active), true);
  assert.equal(needsSync(MarketStatus.Closed), true);
  for (const s of [MarketStatus.Settling, MarketStatus.Settled, MarketStatus.Voided]) assert.equal(needsSync(s), false);
});

test("a result closes a still-active market in the same transaction, then resolves it", () => {
  assert.deepEqual(syncAction(MarketStatus.Active, { status: "resolved", result: 1 }), { kind: "resolve", close: true, winningOutcome: 1 });
  assert.deepEqual(syncAction(MarketStatus.Closed, { status: "resolved", result: 0 }), { kind: "resolve", close: false, winningOutcome: 0 });
  assert.equal(syncAction(MarketStatus.Closed, { status: "resolved" }), null);
});

test("void, close and nothing to do", () => {
  assert.deepEqual(syncAction(MarketStatus.Active, { status: "voided" }), { kind: "void" });
  assert.deepEqual(syncAction(MarketStatus.Closed, { status: "voided" }), { kind: "void" });
  assert.deepEqual(syncAction(MarketStatus.Active, { status: "closed" }), { kind: "close" });
  assert.equal(syncAction(MarketStatus.Closed, { status: "closed" }), null);
  assert.equal(syncAction(MarketStatus.Active, { status: "open" }), null);
  assert.equal(syncAction(MarketStatus.Settling, { status: "resolved", result: 0 }), null);
});

test("settling and voided markets with open positions are paid out", () => {
  const m = (status: MarketStatus, openPositions: number) => ({ status, openPositions, settleDeadline: 0n });
  assert.equal(needsSettlement(m(MarketStatus.Settling, 2)), true);
  assert.equal(needsSettlement(m(MarketStatus.Voided, 1)), true);
  assert.equal(needsSettlement(m(MarketStatus.Settling, 0)), false);
  assert.equal(needsSettlement(m(MarketStatus.Settled, 0)), false);
  assert.equal(needsSettlement(m(MarketStatus.Active, 3)), false);
});

test("a market still settling after its deadline is reported", () => {
  const m = { status: MarketStatus.Settling, openPositions: 1, settleDeadline: 1_000n };
  assert.equal(secondsPastSettlingWindow(m, 1_000), null, "on time");
  assert.equal(secondsPastSettlingWindow(m, 1_090), 90);
  assert.equal(secondsPastSettlingWindow({ ...m, openPositions: 0 }, 5_000), null, "all settled");
  assert.equal(secondsPastSettlingWindow({ ...m, status: MarketStatus.Settled }, 5_000), null);
});

test("an earlier source close brings reduce-only forward by the same amount, never later or into the past", () => {
  const m = { status: MarketStatus.Active, closeTs: 10_000n, reduceOnlyTs: 9_700n };
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 9_000 }, 8_000), 8_700n);
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 8_100 }, 8_000), 8_000n);
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 10_000 }, 8_000), null);
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 12_000 }, 8_000), null);
  assert.equal(earlierReduceOnly(m, { status: "closed", closeTime: 10_000 }, 8_000), 8_000n);
  assert.equal(earlierReduceOnly(m, { status: "resolved", closeTime: 10_000 }, 8_000), 8_000n);
  assert.equal(earlierReduceOnly(m, { status: "closed", closeTime: 10_000 }, 9_800), null);
  assert.equal(earlierReduceOnly({ ...m, status: MarketStatus.Closed }, { status: "closed", closeTime: 10_000 }, 8_000), null);
});

test("the closing snapshot is frozen from live marks once the source closes, or from the existing one after an outage", () => {
  const m = { status: MarketStatus.Active, closingFrozenAt: 0n, atRiskPositions: 2 };
  assert.equal(freezeMode(m, "open"), null);
  assert.equal(freezeMode(m, "closed"), "push");
  assert.equal(freezeMode({ ...m, status: MarketStatus.Closed }, "closed"), "push");
  assert.equal(freezeMode(m, "resolved"), "existing");
  assert.equal(freezeMode(m, "voided"), null);
  assert.equal(freezeMode({ ...m, closingFrozenAt: 5n }, "closed"), null);
  assert.equal(freezeMode({ ...m, atRiskPositions: 0 }, "closed"), null);
  assert.equal(freezeMode({ ...m, status: MarketStatus.Settling }, "resolved"), null);
});

test("while source data rights are pending: markets with positions freeze, empty ones void after their close", () => {
  const base = { status: MarketStatus.Active, openPositions: 0, closeTs: 1_000n };
  assert.equal(pausedAction({ ...base, openPositions: 2 }, 2_000), "freeze");
  assert.equal(pausedAction(base, 999), "wait");
  assert.equal(pausedAction(base, 1_000), "void");
  assert.equal(pausedAction({ ...base, status: MarketStatus.Closed }, 2_000), "void");
  assert.equal(pausedAction({ ...base, status: MarketStatus.Settling, openPositions: 3 }, 2_000), null);
  assert.equal(pausedAction({ ...base, status: MarketStatus.Voided }, 2_000), null);
});
