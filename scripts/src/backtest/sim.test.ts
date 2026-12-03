import assert from "node:assert/strict";
import { test } from "node:test";
import { bankruptcyPrice, due, equity, floorFor, fullyPaid, liquidate, liquidationPrice, openPosition, partialFraction, simulate, type PricePoint, type RiskParams } from "./sim";

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const base: RiskParams = { maint: 0.2, penalty: 0.5, insuranceShare: 0.5, partial: false, targetRatio: 0.3, minRemaining: 0.1, settleWindowSecs: 0 };
const bars = (closes: number[], step = 60): PricePoint[] => closes.map((c, i) => ({ t: i * step, o: c, l: c, c }));

test("2x at 50c: bankruptcy 25c, liquidation 31.25c at a 20% maintenance ratio", () => {
  const p = openPosition(0.5, 2);
  close(p.shares, 4);
  close(bankruptcyPrice(p), 0.25);
  close(liquidationPrice(p, 0.2), 0.3125);
  close(equity(p, 0.3125) / (p.shares * 0.3125), 0.2);
});

test("1x is never liquidated: bankruptcy and liquidation prices are 0", () => {
  const p = openPosition(0.4, 1);
  close(bankruptcyPrice(p), 0);
  close(liquidationPrice(p, 0.2), 0);
});

test("full liquidation returns the equity minus the penalty", () => {
  const p = openPosition(0.5, 2);
  const s = liquidate(p, 0.3125, base, false);
  const E = equity(p, 0.3125);
  close(s.returned, E * 0.5);
  close(s.penalty, E * 0.5);
  assert.equal(s.position, null);
  close(s.shortfall, 0);
});

test("a gap through the bankruptcy price is a shortfall, nothing returned", () => {
  const p = openPosition(0.5, 2);
  const s = liquidate(p, 0.2, base, false);
  close(s.returned, 0);
  close(s.shortfall, -equity(p, 0.2));
  close(s.shortfall, 0.2);
});

test("a partial liquidation leaves the rest exactly at the target ratio", () => {
  const r = { ...base, partial: true };
  const p = openPosition(0.5, 2);
  const x = 0.3125;
  const f = partialFraction(p, x, r);
  assert.ok(f > 0 && f < 1, String(f));
  const s = liquidate(p, x, r, true);
  assert.ok(s.position);
  close(equity(s.position, x) / (s.position.shares * x), r.targetRatio);
  close(s.position.shares, (1 - f) * p.shares);
  close(s.penalty, r.penalty * f * equity(p, x));
});

test("a falling price liquidates as it crosses the line, not at the bar's low", () => {
  const path: PricePoint[] = [{ t: 0, o: 0.5, l: 0.5, c: 0.5 }, { t: 60, o: 0.4, l: 0.28, c: 0.3 }];
  const o = simulate(path, 0, 2, false, 120, { ...base, latencySecs: 0 });
  assert.equal(o.liquidated, true);
  close(o.returned, 0.5 * equity(openPosition(0.5, 2), 0.3125));
  close(o.firstLiqTtc!, 60);
});

test("a price that opens below the line liquidates at the open (a gap)", () => {
  const path: PricePoint[] = [{ t: 0, o: 0.5, l: 0.5, c: 0.5 }, { t: 60, o: 0.22, l: 0.2, c: 0.21 }];
  const o = simulate(path, 0, 2, false, 120, { ...base, latencySecs: 0 });
  close(o.returned, 0);
  close(o.shortfall, 4 * (0.25 - 0.22));
});

test("a winner settles at $1: margin plus shares times the gain", () => {
  const o = simulate(bars([0.5, 0.55, 0.6]), 0, 2, true, 180, base);
  assert.equal(o.liquidated, false);
  close(o.returned, 1 + 4 * 0.5);
});

test("a leveraged loser: the jump leaves nothing and a shortfall; the glide liquidates it on the way down", () => {
  const path = bars([0.5, 0.48, 0.45]);
  const jump = simulate(path, 0, 2, false, 180, base);
  close(jump.returned, 0);
  close(jump.shortfall, 1);
  const glide = simulate(path, 0, 2, false, 180, { ...base, settleWindowSecs: 600 });
  assert.equal(glide.liquidatedInSettling, true);
  close(glide.returned, 0.5 * equity(openPosition(0.5, 2), 0.3125));
  close(glide.shortfall, 0);
});

test("a 1x loser loses its margin either way, with no shortfall", () => {
  const o = simulate(bars([0.5, 0.4, 0.3]), 0, 1, false, 180, { ...base, settleWindowSecs: 600 });
  assert.equal(o.liquidated, false);
  close(o.returned, 0);
  close(o.shortfall, 0);
});

test("flattening to 1x keeps the equity and leaves nothing to lose beyond it", async () => {
  const { flatten } = await import("./sim");
  const p = openPosition(0.5, 2);
  const f = flatten(p, 0.6);
  close(equity(f, 0.6), equity(p, 0.6));
  close(f.shares * 0.6, equity(f, 0.6));
  close(equity(f, 0), 0);
});

test("cut to 1x before close: a 2x loser ends with no shortfall", () => {
  const path = bars([0.5, 0.55, 0.6, 0.6]);
  const o = simulate(path, 0, 2, false, 240, { ...base, flatBeforeCloseSecs: 120 });
  close(o.shortfall, 0);
  close(o.returned, 0);
});

test("a dip that recovers within the period liquidates only under the every-tick stress trigger", () => {
  const path: PricePoint[] = [{ t: 0, o: 0.5, l: 0.5, c: 0.5 }, { t: 60, o: 0.45, l: 0.29, c: 0.44 }];
  assert.equal(simulate(path, 0, 2, true, 120, base).liquidated, false);
  assert.equal(simulate(path, 0, 2, true, 120, { ...base, trigger: "low" }).liquidated, true);
});

test("the bot lands 9 s after the crossing: on a fast fall the price is lower by then", async () => {
  const { executionPrice } = await import("./sim");
  const bar = { t: 60, o: 0.5, l: 0.2, c: 0.2 };
  close(executionPrice(bar, 0.3125, base), 0.5 - 0.3 * (46.5 / 60));
  const gap = { t: 60, o: 0.25, l: 0.15, c: 0.15 };
  close(executionPrice(gap, 0.3125, base), 0.25 - 0.1 * (9 / 60));
  close(executionPrice({ t: 3600, o: 0.5, l: 0.2, c: 0.2 }, 0.3125, { ...base, periodSecs: 3600 }), 0.5 - 0.3 * ((0.1875 / 0.3) * 3600 + 9) / 3600);
});

test("a floor keeps the liquidation line at least that far above bankruptcy", () => {
  const p = openPosition(0.5, 1.5);
  close(liquidationPrice(p, 0.2), (0.5 / 3) / 0.8);
  close(liquidationPrice(p, 0.2, 0.05), 0.5 / 3 + 0.05);
  close(liquidationPrice(openPosition(0.5, 4), 0.2, 0.05), 0.375 / 0.8);
  close(liquidationPrice(openPosition(0.5, 1), 0.2, 0.05), 0);
  const oneX = openPosition(0.5, 1, 10);
  assert.ok(liquidationPrice(oneX, 0.2, 0.05) < 0.002, String(liquidationPrice(oneX, 0.2, 0.05)));
});

test("fees: the open fee comes out of the margin; the profit fee out of the gain", () => {
  close(openPosition(0.5, 2, 10).margin, 1 - 0.002);
  const o = simulate(bars([0.5, 0.6, 0.7]), 0, 2, true, 180, { ...base, openFeeBps: 10, profitFeeBps: 1_000 });
  const gross = 0.998 + 4 * 0.5;
  close(o.returned, gross - 0.1 * (gross - 1));
});


const program: RiskParams = {
  ...base, partial: true, partialBuffer: true, maintFloor: 0.05, fullyPaidExempt: true, refuseDueOpens: true, openFeeBps: 10,
};

test("program partial: 4x at 40c liquidated at 37.55c closes half and leaves 30%", () => {
  const p = openPosition(0.4, 4, 10);
  close(partialFraction(p, 0.3755, program), 0.5);
  const s = liquidate(p, 0.3755, program, true);
  assert.ok(s.position);
  close(equity(s.position, 0.3755) / (s.position.shares * 0.3755), 0.3, 1e-9);
});

test("program partial at the floor line: 1.5x at 30c at 15.03c closes half, with 2.5c of room", () => {
  const p = openPosition(0.3, 1.5, 10);
  close(bankruptcyPrice(p), 0.1003, 1e-12);
  assert.ok(due(p, 0.1503 - 1e-9, 0.2, 0.05) && !due(p, 0.1504, 0.2, 0.05));
  close(partialFraction(p, 0.1503, program), 0.5, 1e-9);
  const s = liquidate(p, 0.1503, program, true);
  assert.ok(s.position && !due(s.position, 0.1253 + 1e-6, 0.2, 0.05) && due(s.position, 0.1253 - 1e-6, 0.2, 0.05));
});

test("program: a 1x position is fully paid and never liquidated", () => {
  const p = openPosition(0.5, 1, 10);
  assert.ok(fullyPaid(p));
  assert.ok(!fullyPaid(openPosition(0.5, 2, 10)));
  const path = bars([0.5, 0.2, 0.01, 0.01, 0.6]);
  const o = simulate(path, 0, 1, true, 4 * 60, program);
  assert.equal(o.liquidated, false);
  close(o.returned, 0.999 + 2 * 0.5, 1e-9);
});

test("program: an open liquidatable at its own price is refused; a scaled floor allows it", () => {
  const path = bars([0.1, 0.1, 0.1]);
  assert.equal(simulate(path, 0, 2, true, 120, program).refused, true, "2x at 10c with a 5c floor");
  assert.equal(simulate(path, 0, 1.5, true, 120, program).refused, false, "1.5x at 10c");
  assert.equal(simulate(path, 0, 2, true, 120, { ...program, maintFloor: undefined, floorShare: 0.15 }).refused, false);
});

test("program: with a fixed and a scaled floor, the larger applies (as liq_floor_for)", () => {
  const at = (e: number) => openPosition(e, 2, 10);
  const both = { ...program, maintFloor: 0.05, floorShare: 0.15 };
  assert.equal(floorFor(at(0.1), both), 0.05, "5c beats 15% of 10c");
  assert.ok(Math.abs(floorFor(at(0.5), both) - 0.075) < 1e-12, "15% of 50c beats 5c");
  assert.ok(Math.abs(floorFor(at(0.5), { ...program, maintFloor: undefined, floorShare: 0.15 }) - 0.075) < 1e-12);
  assert.equal(floorFor(at(0.5), { ...program, floorShare: undefined }), 0.05);
  assert.equal(floorFor(at(0.5), { ...program, maintFloor: undefined, floorShare: undefined }), 0);
});

test("program: a position worth under the minimum is liquidated in full", () => {
  const p = openPosition(0.4, 4, 10);
  const small = { ...program, marginUsd: 2, minPartialValueUsd: 10 };
  assert.equal(liquidate(p, 0.3755, small, true).position, null, "$2 at 4x is worth $7.51 at 37.55c");
  assert.ok(liquidate(p, 0.3755, { ...small, marginUsd: 100 }, true).position, "$100 at 4x: partial");
});

test("the outcome reports the fees paid (P1-05 funds a share of them)", () => {
  const r = { ...base, openFeeBps: 10, profitFeeBps: 1_000 };
  const o = simulate(bars([0.5, 0.6, 0.7]), 0, 2, true, 180, r);
  close(o.openFee!, 0.002);
  close(o.profitFee!, 0.1998);
  close(o.returned, 2.998 - 0.1998);
  assert.equal(simulate(bars([0.5, 0.45, 0.4]), 0, 2, false, 180, r).profitFee, 0);
});
