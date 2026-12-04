import assert from "node:assert/strict";
import { test } from "node:test";
import { PRICE_SCALE, SHARE, USD } from "./constants";
import {
  bankruptcyPrice,
  closeAmounts,
  deleverageAmounts,
  fullyPaid,
  holdingFee,
  isLiquidatable,
  liquidationAmounts,
  liquidationDue,
  liquidationPrice,
  type LiquidationRule,
  entryMarginBps,
  liquidationRuleOf,
  needsClosing,
  liqFloorFor,
  liqFloorOf,
  lpAssetsForShares,
  lpPriceBand,
  lpQuotePrice,
  lpSharesAtPrice,
  lpSharesForDeposit,
  lpUsdcAtPrice,
  reduceSlice,
  maxOpenLeverageBps,
  mulDivCeil,
  openAmounts,
  pnl,
  positionHealth,
  positionLiquidatable,
} from "./math";

const usd = (x: number) => BigInt(Math.round(x * 1_000_000));

test("worked example: open", () => {
  const o = openAmounts(200n * USD, 20_000n, 400_000n, 10n);
  assert.equal(o.notional, 400n * USD);
  assert.equal(o.shares, 1_000n * SHARE);
  assert.equal(o.openFee, usd(0.4));
  assert.equal(o.margin, usd(199.6));
  assert.equal(o.maxPayout, 600n * USD);
});

test("worked example: closes", () => {
  const win = closeAmounts(usd(199.6), 1_000n * SHARE, 400_000n, 600_000n, 0n, 1_000n, 3_000n);
  assert.equal(win.toTrader, usd(379.6));
  assert.equal(win.profitFee, 20n * USD);
  assert.equal(win.toProtocol, 6n * USD);
  assert.equal(win.lpDelta, -186n * USD);
  const loss = closeAmounts(usd(199.6), 1_000n * SHARE, 400_000n, 350_000n, 0n, 1_000n, 3_000n);
  assert.equal(loss.toTrader, usd(149.6));
  assert.equal(loss.lpDelta, 50n * USD);
  const yes = closeAmounts(usd(199.6), 1_000n * SHARE, 400_000n, PRICE_SCALE, 0n, 1_000n, 3_000n);
  assert.equal(yes.toTrader, usd(739.6));
});

test("liquidation boundary and price", () => {
  const o = openAmounts(100n * USD, 40_000n, 400_000n, 10n);
  assert.equal(isLiquidatable(o.margin, o.shares, 400_000n, 375_500n, 0n, 2_000n), true);
  assert.equal(isLiquidatable(o.margin, o.shares, 400_000n, 375_501n, 0n, 2_000n), false);
  assert.equal(liquidationPrice(o.margin, o.shares, 400_000n, 2_000n), 375_500n);
  assert.equal(liquidationPrice(100n * USD, o.shares, 400_000n, 2_000n), 375_000n);
  assert.ok(liquidationPrice(o.margin, o.shares, 400_000n, 2_000n, usd(0.4)) > 375_500n);
  const o1 = openAmounts(100n * USD, 10_000n, 400_000n, 10n);
  assert.ok(liquidationPrice(o1.margin, o1.shares, 400_000n, 2_000n) < 1_000n);
});

test("holding fee", () => {
  assert.equal(holdingFee(400n * USD, 5n, 0n, 86_400n), usd(0.2));
  assert.equal(holdingFee(400n * USD, 5n, 100n, 50n), 0n);
});

test("rounding favours the pool", () => {
  assert.equal(pnl(1n, 400_000n, 399_999n), -1n);
  assert.equal(pnl(1n, 399_999n, 400_000n), 0n);
  const o = openAmounts(USD, 30_000n, 333_333n, 10n);
  assert.equal(o.shares, 9_000_009n);
  assert.equal(o.maxPayout, mulDivCeil(9_000_009n, 666_667n, PRICE_SCALE));
});

test("lp shares", () => {
  assert.equal(lpSharesForDeposit(1_000n * USD, 0n, 0n), 1_000n * USD);
  const s = lpSharesForDeposit(1_000n * USD, 2_000n * USD, 1_000n * USD);
  assert.ok(s < 501n * USD && s > 499n * USD);
  assert.ok(lpAssetsForShares(s, 3_000n * USD, 1_000n * USD + s) <= 1_000n * USD);
});

test("position health view", () => {
  const o = openAmounts(100n * USD, 40_000n, 400_000n, 10n);
  const pos = { shares: o.shares, entryPrice: 400_000n, notional: o.notional, margin: o.margin, lastFeeTs: 0n };
  const cfg = { holdingFeeBpsPerDay: 5, maintMarginBps: 2_000, profitFeeBps: 1_000, protocolShareBps: 3_000 };
  const h = positionHealth(pos, 400_000n, 0n, cfg);
  assert.equal(h.pnl, 0n);
  assert.equal(h.liquidatable, false);
  assert.equal(h.liquidationPrice, 375_500n);
  assert.equal(h.closeValue, o.margin);
  assert.equal(positionHealth(pos, 375_500n, 0n, cfg).liquidatable, true);
});

test("deleverage golden values match the Rust program", () => {
  const cases: [bigint[], Record<string, bigint>][] = [
    [[99800000n, 400000000n, 500000n, 600000n, 0n], { shares: 230105551n, margin: 115090499n, pnl: 16989444n, profitFee: 1698945n, toProtocol: 509683n, lpDelta: -15800182n, marginDelta: 15290499n }],
    [[99800000n, 400000000n, 500000n, 400000n, 0n], { shares: 149499995n, margin: 74749999n, pnl: -25050001n, profitFee: 0n, toProtocol: 0n, lpDelta: 25050001n, marginDelta: -25050001n }],
    [[99600000n, 1000000000n, 400000n, 380000n, 1234n], { shares: 209470431n, margin: 83788174n, pnl: -15810592n, profitFee: 0n, toProtocol: 0n, lpDelta: 15811826n, marginDelta: -15811826n }],
  ];
  for (const [[m, s, e, x, hf], want] of cases) {
    const d = deleverageAmounts(m!, s!, e!, x!, hf!, 1_000n, 3_000n);
    assert.deepEqual(
      { shares: d.shares, margin: d.margin, pnl: d.pnl, profitFee: d.profitFee, toProtocol: d.toProtocol, lpDelta: d.lpDelta, marginDelta: d.marginDelta },
      want,
    );
  }
});

test("deleverage refuses 1x and insolvent positions, like the program", () => {
  const o = openAmounts(100_000_000n, 10_000n, 500_000n, 0n);
  assert.throws(() => deleverageAmounts(o.margin, o.shares, 500_000n, 400_000n, 0n, 1_000n, 3_000n), /AlreadyDeleveraged/);
  assert.throws(() => deleverageAmounts(99_800_000n, 400_000_000n, 500_000n, 240_000n, 0n, 1_000n, 3_000n), /PositionInsolvent/);
});

test("a cut takes a holding fee above the margin from the realised gain, matching the program", () => {
  const d = deleverageAmounts(20_000_000n, 400_000_000n, 500_000n, 600_000n, 30_000_000n, 1_000n, 3_000n);
  assert.deepEqual([d.shares, d.margin, d.pnl, d.profitFee, d.holdingFee], [44_055_551n, 22_034_999n, 35_594_444n, 3_559_445n, 30_000_000n]);
  assert.equal(d.lpDelta + d.marginDelta + d.toProtocol, 0n);
});



const M4 = 99_600_000n;
const S4 = 1_000_000_000n;
const E4 = 400_000n;
const RULE: LiquidationRule = {
  maintBps: 2_000n,
  floor: 50_000n,
  partial: true,
  targetBps: 3_000n,
  penaltyBps: 5_000n,
  minRemainingBps: 1_000n,
  minPartialValue: 10_000_000n,
  profitFeeBps: 1_000n,
  protocolShareBps: 3_000n,
};

test("bankruptcy price is where equity is zero, like the program", () => {
  assert.equal(bankruptcyPrice(M4, S4, E4, 0n), 300_400n);
  assert.equal(bankruptcyPrice(M4, S4, E4, 400_000n), 300_800n);
  assert.equal(bankruptcyPrice(400_000_000n, S4, E4, 0n), 0n);
});

test("the floor liquidates near bankruptcy, and the liquidation price includes it", () => {
  const [m, s, e] = [99_850_000n, 500_000_000n, 300_000n];
  assert.equal(liquidationDue(m, s, e, 150_300n, 0n, 2_000n, 50_000n), true);
  assert.equal(liquidationDue(m, s, e, 150_301n, 0n, 2_000n, 50_000n), false);
  assert.equal(liquidationPrice(m, s, e, 2_000n, 0n, 50_000n), 150_300n);
  const ratioOnly = liquidationPrice(m, s, e, 2_000n);
  assert.ok(ratioOnly < 150_300n && isLiquidatable(m, s, e, ratioOnly, 0n, 2_000n));
  assert.equal(isLiquidatable(m, s, e, ratioOnly + 1n, 0n, 2_000n), false);
});

test("liquidation golden values match the Rust program", () => {
  const cases: [bigint, [boolean, bigint, bigint, bigint, bigint, bigint]][] = [
    [375_500n, [false, 500_000_000n, 68_575_000n, 18_775_000n, 0n, 31_025_000n]],
    [310_000n, [true, 1_000_000_000n, 0n, 4_800_000n, 4_800_000n, 94_800_000n]],
    [100_000n, [true, 1_000_000_000n, 0n, 0n, 0n, 99_600_000n]],
  ];
  for (const [mark, want] of cases) {
    const l = liquidationAmounts(M4, S4, E4, mark, 0n, RULE);
    assert.deepEqual([l.full, l.closedShares, l.margin, l.penalty, l.toTrader, l.lpDelta], want, `mark ${mark}`);
    assert.equal(l.lpDelta + l.marginDelta + l.toProtocol, -l.toTrader, "balances");
  }
  assert.equal(liquidationAmounts(M4, S4, E4, 375_500n, 0n, RULE).closePrice, 337_950n);
  const old = liquidationAmounts(M4, S4, E4, 375_500n, 0n, { ...RULE, partial: false, penaltyBps: 10_000n, floor: 0n });
  assert.deepEqual([old.full, old.toTrader, old.lpDelta], [true, 0n, M4]);
});

test("a partial at the floor line closes half and leaves 2.5c of room, like the program", () => {
  const [m, s, e] = [99_850_000n, 500_000_000n, 300_000n];
  const l = liquidationAmounts(m, s, e, 150_300n, 0n, RULE);
  assert.deepEqual([l.full, l.closedShares], [false, 250_000_000n]);
  assert.equal(liquidationDue(l.margin, l.shares, e, 125_301n, 0n, 2_000n, 50_000n), false);
  assert.equal(liquidationDue(l.margin, l.shares, e, 125_300n, 0n, 2_000n, 50_000n), true);
});

test("floor case golden values match the Rust program", () => {
  const cases: [bigint[], [bigint, boolean, boolean, boolean]][] = [
    [[99_900_000n, 100_000n, 0n, 200_000_000n, 500_000n, 15_000n, 1_500_000n], [8_000n, true, true, false]],
    [[99_800_000n, 200_000n, 0n, 2_000_000_000n, 100_000n, 100_000n, 0n], [50_100n, true, false, true]],
    [[99_850_000n, 150_000n, 0n, 1_500_000_000n, 100_000n, 100_000n, 0n], [33_434n, false, false, false]],
  ];
  for (const [[m, f, p, s, e, x, h], want] of cases) {
    assert.deepEqual(
      [
        bankruptcyPrice(m!, s!, e!, h!),
        liquidationDue(m!, s!, e!, x!, h!, 2_000n, 50_000n),
        fullyPaid(m!, f!, p!, s!, e!),
        positionLiquidatable(m!, f!, p!, s!, e!, x!, h!, 2_000n, 50_000n),
      ],
      want,
    );
  }
});

test("the floor caps leverage at low prices, as the program's open check does", () => {
  const steps = [10_000n, 15_000n, 20_000n, 25_000n, 30_000n, 35_000n, 40_000n];
  const max = (cents: bigint) => maxOpenLeverageBps(steps, 100_000_000n, cents * 10_000n, 10n, 2_000n, 50_000n);
  assert.equal(max(50n), 40_000n);
  assert.equal(max(20n), 35_000n, "4x at 20c is due at once");
  assert.equal(max(15n), 25_000n, "3x at 15c is due at once");
  assert.equal(max(10n), 15_000n, "2x at 10c is due at once");
  assert.equal(max(5n), 15_000n, "under 2x the floor's gap is capped at the bankruptcy price");
  assert.equal(maxOpenLeverageBps(steps, 100_000_000n, 100_000n, 10n, 2_000n, 0n), 40_000n);
});

test("a fully paid position shows no liquidation price and is never liquidatable", () => {
  const o = openAmounts(100_000_000n, 10_000n, 500_000n, 10n);
  const pos = { margin: o.margin, shares: o.shares, entryPrice: 500_000n, notional: o.notional, lastFeeTs: 0n, openFee: o.openFee, holdingFeePaid: 0n };
  const cfg = { holdingFeeBpsPerDay: 5, maintMarginBps: 2_000, liqFloor: 50_000, profitFeeBps: 1_000, protocolShareBps: 3_000 };
  const h = positionHealth(pos, 15_000n, 30n * 86_400n, cfg);
  assert.deepEqual([h.liquidatable, h.liquidationPrice], [false, 0n]);
  const old = positionHealth({ ...pos, openFee: undefined, holdingFeePaid: undefined }, 15_000n, 30n * 86_400n, cfg);
  assert.equal(old.liquidatable, true);
});

test("the floor scales with the entry price (P1-03), as liq_floor_for does", () => {
  const cases: [[bigint, bigint, bigint], bigint][] = [
    [[0n, 1_500n, 500_000n], 75_000n],
    [[0n, 1_500n, 100_000n], 15_000n],
    [[50_000n, 1_500n, 100_000n], 50_000n],
    [[50_000n, 1_500n, 500_000n], 75_000n],
    [[0n, 1_500n, 333_333n], 50_000n],
    [[0n, 0n, 500_000n], 0n],
    [[0n, 1_500n, 1n], 1n],
  ];
  for (const [[fixed, bps, entry], want] of cases) assert.equal(liqFloorFor(fixed, bps, entry), want);
  assert.equal(liqFloorOf({ liqFloor: 0, liqFloorEntryBps: 1_500 }, 500_000n), 75_000n);
  assert.equal(liqFloorOf({ liqFloor: 50_000 }, 500_000n), 50_000n);
});

test("scaled floor golden values match the program", () => {
  const o = openAmounts(100n * USD, 15_000n, 100_000n, 10n);
  const floor = liqFloorFor(0n, 1_500n, 100_000n);
  const due = (x: bigint, f: bigint) => liquidationDue(o.margin, o.shares, 100_000n, x, 0n, 2_000n, f);
  assert.ok(due(48_433n, floor) && !due(48_434n, floor));
  assert.ok(due(66_867n, 50_000n) && !due(66_868n, 50_000n));
  assert.ok(due(41_791n, 0n) && !due(41_792n, 0n));
  assert.equal(liquidationPrice(o.margin, o.shares, 100_000n, 2_000n, 0n, floor), 48_433n);
  assert.equal(liquidationPrice(o.margin, o.shares, 100_000n, 2_000n, 0n, 50_000n), 66_867n);
  assert.equal(liquidationPrice(o.margin, o.shares, 100_000n, 2_000n, 0n, 0n), 41_791n);
  const rule: LiquidationRule = {
    maintBps: 2_000n, floor, partial: true, targetBps: 4_000n, penaltyBps: 2_500n, minRemainingBps: 1_000n,
    minPartialValue: 10n * USD, profitFeeBps: 1_000n, protocolShareBps: 3_000n,
  };
  const l = liquidationAmounts(o.margin, o.shares, 100_000n, 48_433n, 0n, rule);
  assert.deepEqual(
    [l.full, l.closedShares, l.shares, l.margin, l.penalty, l.closePrice, l.lpDelta],
    [false, 857_159_184n, 642_840_816n, 52_434_596n, 3_214_276n, 44_683n, 47_415_404n],
  );
  const rest = (x: bigint) => liquidationDue(l.margin, l.shares, 100_000n, x, 0n, 2_000n, floor);
  assert.ok(!rest(48_433n) && !rest(33_434n) && rest(33_433n));
  const o4 = openAmounts(100n * USD, 40_000n, 100_000n, 10n);
  const atOpen = (f: bigint) => positionLiquidatable(o4.margin, o4.openFee, 0n, o4.shares, 100_000n, 100_000n, 0n, 2_000n, f);
  assert.ok(!atOpen(floor) && atOpen(50_000n));
  const o2 = openAmounts(100n * USD, 20_000n, 500_000n, 10n);
  const f50 = liqFloorFor(0n, 1_500n, 500_000n);
  const due2 = (x: bigint, f: bigint) => liquidationDue(o2.margin, o2.shares, 500_000n, x, 0n, 2_000n, f);
  assert.ok(due2(325_500n, f50) && !due2(325_501n, f50));
  assert.ok(due2(313_125n, 0n) && !due2(313_126n, 0n));
});

test("15% of entry allows 4x at every price; 25% caps it at 3.5x", () => {
  const steps = [10_000n, 15_000n, 20_000n, 25_000n, 30_000n, 35_000n, 40_000n];
  const max = (cents: bigint, bps: bigint) => {
    const p = cents * 10_000n;
    return maxOpenLeverageBps(steps, 100n * USD, p, 10n, 2_000n, liqFloorFor(0n, bps, p));
  };
  for (const c of [1n, 5n, 10n, 15n, 20n, 50n, 90n]) assert.equal(max(c, 1_500n), 40_000n, `${c}c`);
  assert.equal(max(10n, 2_500n), 35_000n);
  assert.equal(max(50n, 2_500n), 35_000n);
});

test("the rule and the health preview use the floor for the position's entry price", () => {
  const cfg = {
    maintMarginBps: 2_000, liqFloor: 0, liqFloorEntryBps: 1_500, liqPartial: true, liqTargetBps: 4_000,
    liqPenaltyBps: 2_500, liqMinRemainingBps: 1_000, liqMinPartialValue: "10000000", profitFeeBps: 1_000,
    protocolShareBps: 3_000, holdingFeeBpsPerDay: 5,
  };
  assert.equal(liquidationRuleOf(cfg, 100_000n).floor, 15_000n);
  assert.equal(liquidationRuleOf(cfg, 500_000n).floor, 75_000n);
  const o = openAmounts(100n * USD, 15_000n, 100_000n, 10n);
  const pos = { margin: o.margin, shares: o.shares, entryPrice: 100_000n, notional: o.notional, lastFeeTs: 0n, openFee: o.openFee, holdingFeePaid: 0n };
  const h = positionHealth(pos, 48_434n, 0n, cfg);
  assert.deepEqual([h.liquidatable, h.liquidationPrice], [false, 48_433n]);
  assert.equal(positionHealth(pos, 48_433n, 0n, cfg).liquidatable, true);
});

test("entry margin golden values match the program (P1-04)", () => {
  const s = [
    { withinSecs: 86_400, marginBps: 3_333 },
    { withinSecs: 3_600, marginBps: 5_000 },
    { withinSecs: 900, marginBps: 6_666 },
  ];
  const off = [0, 1, 2].map(() => ({ withinSecs: 0, marginBps: 0 }));
  const cap = 5_000n * USD;
  const cases: [typeof s, bigint, bigint, bigint, bigint, bigint, bigint][] = [
    [s, 200_000n, 2_500n, 2_500n, 0n, cap, 2_500n],
    [s, 86_400n, 2_500n, 2_500n, 0n, cap, 2_500n],
    [s, 86_399n, 2_500n, 2_500n, 0n, cap, 3_333n],
    [s, 3_600n, 2_500n, 2_500n, 0n, cap, 3_333n],
    [s, 3_599n, 2_500n, 2_500n, 0n, cap, 5_000n],
    [s, 900n, 2_500n, 2_500n, 0n, cap, 5_000n],
    [s, 899n, 2_500n, 2_500n, 0n, cap, 6_666n],
    [s, -5n, 2_500n, 2_500n, 0n, cap, 6_666n],
    [s, 200_000n, 2_500n, 2_500n, 1_250n * USD, cap, 2_500n],
    [s, 200_000n, 2_500n, 2_500n, 1_250n * USD + 1n, cap, 2_501n],
    [s, 200_000n, 2_500n, 2_500n, 2_500n * USD, cap, 3_334n],
    [s, 200_000n, 2_500n, 2_500n, 5_000n * USD, cap, 5_000n],
    [s, 200_000n, 2_500n, 2_500n, 6_000n * USD, cap, 5_000n],
    [s, 200_000n, 2_500n, 2_500n, 1n, 0n, 5_000n],
    [s, 1_800n, 2_500n, 2_500n, 2_500n * USD, cap, 5_834n],
    [s, 600n, 2_500n, 2_500n, 5_000n * USD, cap, 9_166n],
    [s, 600n, 2_500n, 5_000n, 5_000n * USD, cap, 10_000n],
    [off, -5n, 0n, 0n, 5_000n * USD, cap, 2_500n],
  ];
  for (const [steps, secs, start, addon, reserved, c, want] of cases) {
    assert.equal(entryMarginBps(2_500n, steps, secs, start, addon, reserved, c), want, `${secs} ${reserved}`);
  }
  const meets = (lev: bigint, m: bigint) => 100n * USD * 10_000n >= ((100n * USD * lev) / 10_000n) * m;
  assert.ok(meets(30_000n, 3_333n) && meets(15_000n, 6_666n) && meets(20_000n, 5_000n));
  assert.ok(!meets(35_000n, 3_333n) && !meets(40_000n, 2_501n));
});

test("needs closing golden values match the program (P1-08)", () => {
  const cases: [[bigint, bigint, bigint, bigint, bigint], boolean][] = [
    [[99_600_000n, 400_000n, 0n, 1_000_000_000n, 400_000n], true],
    [[99_900_000n, 100_000n, 0n, 250_000_000n, 400_000n], false],
    [[99_899_999n, 100_000n, 0n, 250_000_000n, 400_000n], true],
    [[99_000_000n, 100_000n, 900_000n, 250_000_000n, 400_000n], false],
  ];
  for (const [[m, f, h, s, e], want] of cases) assert.equal(needsClosing(m, f, h, s, e), want);
});

test("LP share price band and conversions match the program's golden values", () => {
  const [low, high] = lpPriceBand(100_000n * USD, 20_000n * USD, 5_000n * USD, 95_000n * USD);
  assert.deepEqual([low, high], [842_106_925_190n, 1_105_262_049_874n]);
  assert.equal(lpSharesAtPrice(1_000n * USD, low), 1_187_497_656n);
  assert.equal(lpUsdcAtPrice(1_000n * USD, high), 1_105_262_049n);
  assert.equal(lpPriceBand(1_000n, 2_000n, 0n, 95_000n * USD)[0], 10_526_204n);
  assert.throws(() => lpSharesAtPrice(1n, 0n));
  assert.equal(lpQuotePrice(100_000n * USD, 95_000n * USD), lpPriceBand(100_000n * USD, 0n, 0n, 95_000n * USD)[0]);
});

test("a partial close's slice matches the program's golden values", () => {
  assert.deepEqual(reduceSlice(99_600_000n, 1_000_000_000n, 400_000n, 400_000_000n, 250_000_000n), [24_900_000n, 100_000_000n]);
  assert.deepEqual(reduceSlice(99_599_999n, 999_999_999n, 412_345n, 412_344_999n, 333_333_333n), [33_199_999n, 137_448_333n]);
  assert.throws(() => reduceSlice(1n, 10n, 1n, 1n, 10n));
  assert.throws(() => reduceSlice(1n, 10n, 1n, 1n, 0n));
});
