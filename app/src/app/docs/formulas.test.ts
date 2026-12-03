import assert from "node:assert/strict";
import { test } from "node:test";
import { event, example, field, PARAMS_THEN as T, type CaseName, type Ev } from "./examples";
import { closed, gain, holdingFee, liquidatedInFull, lines, opened, partial, voidRefund } from "./formulas";

const b = (e: Ev, key: string) => BigInt(field(e, key));
const n = (v: number) => BigInt(v);

test("the documented open formulas reproduce every real devnet open in the docs", () => {
  for (const name of ["flat", "profit", "journey", "win", "void"] satisfies CaseName[]) {
    const e = event(name, "PositionOpened");
    const o = opened(b(e, "marginIn"), b(e, "leverageBps"), b(e, "entryPrice"), n(T.openFeeBps));
    for (const k of ["notional", "openFee", "margin", "shares", "maxPayout"] as const) assert.equal(o[k], b(e, k), `${name}: ${k}`);
  }
});

test("the documented holding fee and close rules reproduce a flat close and a profitable one", () => {
  const fo = event("flat", "PositionOpened");
  const fc = event("flat", "PositionClosed");
  const flatFee = holdingFee(b(fo, "notional"), n(T.holdingFeeBpsPerDay), b(fc, "ts") - b(fo, "ts"));
  assert.equal(flatFee, b(fc, "holdingFee"));
  assert.equal(closed(b(fc, "margin"), b(fc, "shares"), b(fc, "entryPrice"), b(fc, "exitPrice"), flatFee, n(T.profitFeeBps), n(T.protocolShareBps)).paidOut, b(fc, "toTrader"));

  const po = event("profit", "PositionOpened");
  const pa = event("profit", "MarginAdded");
  const pc = event("profit", "PositionClosed");
  assert.equal(holdingFee(b(po, "notional"), n(T.holdingFeeBpsPerDay), b(pa, "ts") - b(po, "ts")), b(pa, "holdingFee"), "adding margin collects the accrued fee first");
  assert.equal(b(po, "margin") - b(pa, "holdingFee") + b(pa, "amount"), b(pa, "newMargin"));
  const accrued = holdingFee(b(po, "notional"), n(T.holdingFeeBpsPerDay), b(pc, "ts") - b(pa, "ts"));
  const c = closed(b(pc, "margin"), b(pc, "shares"), b(pc, "entryPrice"), b(pc, "exitPrice"), accrued, n(T.profitFeeBps), n(T.protocolShareBps));
  assert.deepEqual(
    [c.gain, c.profitFee, c.toProtocol, c.holdingFee, c.paidOut],
    [b(pc, "pnl"), b(pc, "profitFee"), b(pc, "toProtocol"), b(pc, "holdingFee"), b(pc, "toTrader")],
  );
});

test("the documented liquidation lines and partial-liquidation sizing reproduce both partial liquidations of a real position", () => {
  const entry = b(event("journey", "PositionOpened"), "entryPrice");
  for (const nth of [0, 1]) {
    const l = event("journey", "PositionLiquidated", nth);
    const [shares, margin, fee, mark] = [b(l, "shares"), b(l, "margin"), b(l, "holdingFee"), b(l, "markPrice")];
    const L = lines(margin, shares, entry, fee, n(T.maintMarginBps), n(T.liqFloorEntryBps));
    assert.equal(L.bankruptcy, b(l, "bankruptcyPrice"), `#${nth} bankruptcy price`);
    assert.ok(mark <= L.floorLine, `#${nth} the mark is at or below the floor line`);
    assert.ok(Number(mark) > L.maintenanceLine, `#${nth} and above the maintenance line, so the floor line triggered it`);
    const x = partial(margin, shares, entry, mark, fee, { maintBps: n(T.maintMarginBps), buffer: L.buffer, targetBps: n(T.liqTargetBps), penaltyBps: n(T.liqPenaltyBps) });
    assert.equal(x.equity, b(l, "equity"), `#${nth} equity`);
    assert.equal(x.sharesClosed, b(l, "sharesClosed"), `#${nth} shares closed`);
    assert.equal(x.penalty, b(l, "penalty"), `#${nth} penalty`);
    assert.equal(margin - fee + gain(x.sharesClosed, entry, mark) - x.penalty, b(l, "marginAfter"), `#${nth} margin left`);
  }
});

test("the documented full liquidation keeps the penalty share of what is left and returns the rest", () => {
  const l = event("full", "PositionLiquidated");
  const x = liquidatedInFull(b(l, "equity"), b(l, "shares"), b(l, "markPrice"), n(T.liqPenaltyBps));
  assert.deepEqual([x.penalty, x.returned, x.closePrice], [b(l, "penalty"), b(l, "returned"), b(l, "closePrice")]);
});

test("the documented settlement and void rules reproduce a win, a loss after a cut to 1×, and a void", () => {
  const wo = event("win", "PositionOpened");
  const ws = event("win", "PositionSettled");
  const winFee = holdingFee(b(wo, "notional"), n(T.holdingFeeBpsPerDay), n(example("win").source!.resolvedTs) - b(wo, "ts"));
  const w = closed(b(ws, "margin"), b(ws, "shares"), b(ws, "entryPrice"), 1_000_000n, winFee, n(T.profitFeeBps), n(T.protocolShareBps));
  assert.deepEqual([w.gain, w.profitFee, w.toProtocol, w.holdingFee, w.paidOut], [b(ws, "pnl"), b(ws, "profitFee"), b(ws, "toProtocol"), b(ws, "holdingFee"), b(ws, "payout")]);

  const cut = event("journey", "PositionDeleveraged");
  const ls = event("journey", "PositionSettled");
  const notionalAfterCut = (b(ls, "shares") * b(ls, "entryPrice")) / 1_000_000n;
  const lossFee = holdingFee(notionalAfterCut, n(T.holdingFeeBpsPerDay), n(example("journey").source!.resolvedTs) - b(cut, "ts"));
  const lost = closed(b(ls, "margin"), b(ls, "shares"), b(ls, "entryPrice"), 0n, lossFee, n(T.profitFeeBps), n(T.protocolShareBps));
  assert.deepEqual([lost.gain, lost.holdingFee, lost.paidOut], [b(ls, "pnl"), b(ls, "holdingFee"), b(ls, "payout")], "the holding fee is capped at what is left");

  const vo = event("void", "PositionOpened");
  const vs = event("void", "PositionSettled");
  assert.equal(voidRefund(b(vo, "margin"), b(vo, "openFee"), 0n), b(vs, "payout"));
});
