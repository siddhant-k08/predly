import assert from "node:assert/strict";
import { test } from "node:test";
import { MarketStatus } from "@solpred/sdk";
import { reduceOnlyLeadSecs } from "@solpred/common";
import { closingMarksProblem, earlierReduceOnly, FailureStreaks, freezeMode, needsSettlement, needsSync, pausedAction, secondsPastSettlingWindow, syncAction } from "./plan";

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
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 9_000 }, 8_000, 300), 8_700n);
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 8_100 }, 8_000, 300), 8_000n);
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 10_000 }, 8_000, 300), null);
  assert.equal(earlierReduceOnly(m, { status: "open", closeTime: 12_000 }, 8_000, 300), null);
  assert.equal(earlierReduceOnly(m, { status: "closed", closeTime: 10_000 }, 8_000, 300), 8_000n);
  assert.equal(earlierReduceOnly(m, { status: "resolved", closeTime: 10_000 }, 8_000, 300), 8_000n);
  assert.equal(earlierReduceOnly(m, { status: "closed", closeTime: 10_000 }, 9_800, 300), null);
  assert.equal(earlierReduceOnly({ ...m, status: MarketStatus.Closed }, { status: "closed", closeTime: 10_000 }, 8_000, 300), null);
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

test("after the source moves its close earlier, every later tick keeps reduce-only at the new close minus the series lead", () => {
  const listed = { status: MarketStatus.Active, closeTs: 1_798_779_599n, reduceOnlyTs: 1_798_693_199n };
  const lead = reduceOnlyLeadSecs("KXBTCMINMON-BTC-26DEC31-5250000", { reduceOnlyShortSecs: 300, reduceOnlyLongSecs: 86_400 });
  assert.equal(BigInt(lead), listed.closeTs - listed.reduceOnlyTs, "the lead devnet market 47FvhBJg was listed with");
  const source = { status: "open", closeTime: Number(listed.closeTs) - 3_600 };
  const now = 1_796_310_000;
  const moved = earlierReduceOnly(listed, source, now, lead);
  assert.equal(moved, listed.reduceOnlyTs - 3_600n);
  let m = { ...listed, reduceOnlyTs: moved! };
  for (let tick = 1; tick <= 20; tick++) {
    const next = earlierReduceOnly(m, source, now + tick * 15, lead);
    assert.equal(next, null, `tick ${tick} leaves it at the new close minus the lead`);
    if (next !== null) m = { ...m, reduceOnlyTs: next };
  }
  assert.equal(earlierReduceOnly(m, { ...source, closeTime: source.closeTime - 600 }, now, lead), moved! - 600n, "a second move goes by exactly the new difference");
});

test("a market the source has paused is held: reduce-only stays, nothing is frozen or closed, and it trades again when the source reopens", () => {
  const listed = { status: MarketStatus.Active, closeTs: 1_798_779_599n, reduceOnlyTs: 1_798_693_199n };
  const now = 1_796_310_000;
  const paused = { status: "paused", closeTime: Number(listed.closeTs) };
  assert.equal(earlierReduceOnly(listed, paused, now, 86_400), null);
  assert.equal(freezeMode({ ...listed, closingFrozenAt: 0n, atRiskPositions: 2 }, paused.status), null);
  assert.equal(syncAction(listed.status, paused), null);
  assert.equal(earlierReduceOnly(listed, { ...paused, status: "open" }, now + 3_600, 86_400), null, "reopened at the same close: nothing to move");
});

test("sync failures are counted per market, so one market's success no longer hides another's failures", () => {
  const streaks = new FailureStreaks();
  for (let tick = 0; tick < 3; tick++) {
    streaks.record("market-a", "KXBTCD-26DEC0401-T51499.99: fetch failed");
    streaks.record("market-b", null);
  }
  assert.deepEqual(streaks.atLeast(3), [{ key: "market-a", count: 3, error: "KXBTCD-26DEC0401-T51499.99: fetch failed" }]);
  streaks.record("market-a", null);
  assert.deepEqual(streaks.atLeast(1), [], "one success clears that market's streak");
  streaks.record("market-c", "KXETHD: fetch failed");
  streaks.keepOnly(new Set(["market-a"]));
  assert.deepEqual(streaks.atLeast(1), [], "a market no longer checked, such as a settled one, is forgotten");
});

test("the closing snapshot waits for marks the program will accept", () => {
  const snap = { mark: [690_112n, 261_490n] as const, priceTs: 1_796_331_622n };
  assert.equal(closingMarksProblem(snap, 1_796_331_622, 30), null, "devnet SnapshotPushed 9VMNtgY2…, pushed the second its book was read");
  assert.equal(closingMarksProblem(snap, 1_796_331_652, 30), null, "30 s old is still accepted");
  assert.equal(closingMarksProblem(snap, 1_796_331_653, 30), "the marks are 31s old, over the 30s the program accepts");
  assert.equal(closingMarksProblem({ ...snap, mark: [690_112n, 0n] }, 1_796_331_622, 30), "a side has no mark above 0");
});
