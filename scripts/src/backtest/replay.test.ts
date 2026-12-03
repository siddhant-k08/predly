import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bar, MarketHistory } from "./history";
import { runFund } from "./insurance";
import { HACKATHON, maxLeverageAt, PHASE1, PHASE1_P103, PRESETS, PROVISIONAL, replay } from "./replay";

function market(): MarketHistory {
  const closeTs = 10_000 + 3_600;
  const bars: Bar[] = [];
  for (let m = 1; m <= 60; m++) {
    const yes = m <= 40 ? 0.5 : Math.max(0.2, 0.5 - (m - 40) * 0.03);
    bars.push({ t: 10_000 + m * 60, bid: { o: yes, h: yes, l: yes, c: yes }, ask: { o: yes + 0.02, h: yes + 0.02, l: yes + 0.02, c: yes + 0.02 } });
  }
  return { ticker: "KXBTCD-TEST", series: "KXBTCD", event: "KXBTCD-TEST", kind: "hourly", openTs: 10_000, closeTs, result: 1, periodSecs: 60, volume: 1, bars };
}

test("every trial is opened or refused, and the counts add up", () => {
  const rows = replay([market()], PROVISIONAL);
  assert.equal(rows.length, PROVISIONAL.leverages.length);
  for (const r of rows) {
    assert.equal(r.opened + r.refused, r.trials);
    assert.ok(r.liquidated <= r.opened && r.cuts <= r.opened);
  }
});

test("a falling YES is liquidated at 4x; the winning NO side is paid", () => {
  const r = replay([market()], PROVISIONAL).find((x) => x.leverage === 4)!;
  assert.ok(r.liquidated > 0, "YES entries before the fall are liquidated");
  assert.ok(r.winnersReturned > 1, "NO entries win");
  assert.ok(r.badDebt >= 0);
  assert.ok(Math.abs(r.pool - (1 - r.returned)) < 1e-12, "pool = $1 in minus what was returned");
});

test("a floor of 25% of entry refuses every 4x open; the hackathon rule refuses none", () => {
  const scaled = { ...PROVISIONAL, risk: { ...PROVISIONAL.risk, maintFloor: undefined, floorShare: 0.25 }, leverages: [4] };
  const [r] = replay([market()], scaled);
  assert.equal(r!.refused, r!.trials);
  const [h] = replay([market()], { ...HACKATHON, leverages: [4] });
  assert.equal(h!.refused, 0);
});

test("entries inside the reduce-only window cannot open", () => {
  const all = replay([market()], { ...PROVISIONAL, leverages: [2] })[0]!;
  const longLead = replay([market()], { ...PROVISIONAL, reduceOnlySecs: { hourly: 25 * 60 }, leverages: [2] })[0]!;
  assert.equal(longLead.trials, (all.trials * 3) / 5);
});

test("the chosen rules (phase1, the default preset) refuse no 4x open and match bootstrap.ts", () => {
  const [r] = replay([market()], { ...PHASE1, leverages: [4] });
  assert.equal(r!.refused, 0);
  assert.equal(PRESETS.phase1, PHASE1);
  const k = PHASE1.risk;
  assert.deepEqual(
    [k.maintFloor, k.floorShare, k.targetRatio, k.penalty, k.maint, k.minRemaining, k.minPartialValueUsd],
    [0, 0.15, 0.4, 0.25, 0.2, 0.1, 10],
  );
  assert.deepEqual(PHASE1.reduceOnlySecs, { hourly: 300, monthly: 86_400, cpi: 86_400, gas: 86_400 });
  assert.deepEqual(PHASE1.entryMargin, {
    baseBps: 2_500,
    steps: [
      { withinSecs: 86_400, marginBps: 3_333 },
      { withinSecs: 3_600, marginBps: 5_000 },
      { withinSecs: 900, marginBps: 6_666 },
    ],
  });
  assert.equal(PHASE1_P103.entryMargin, undefined);
  assert.deepEqual(PHASE1_P103.risk, PHASE1.risk);
});

test("an entry margin by time to close caps each trial's leverage (P1-04)", () => {
  const curve = { baseBps: 2_500, steps: [{ withinSecs: 3_600, marginBps: 5_000 }, { withinSecs: 900, marginBps: 6_666 }] };
  assert.equal(maxLeverageAt(curve, 4_000), 4);
  assert.equal(maxLeverageAt(curve, 3_599), 2);
  assert.ok(Math.abs(maxLeverageAt(curve, 600) - 1.5002) < 1e-4);
  assert.equal(maxLeverageAt(undefined, 0), Infinity);
  const [capped] = replay([market()], { ...PHASE1_P103, entryMargin: curve, leverages: [4] });
  const [twoX] = replay([market()], { ...PHASE1_P103, entryMargin: { baseBps: 2_500, steps: [{ withinSecs: 3_600, marginBps: 5_000 }] }, leverages: [4] });
  const [plain] = replay([market()], { ...PHASE1_P103, leverages: [2] });
  assert.deepEqual([twoX!.leverageUsed, twoX!.returned, twoX!.liquidated], [2, plain!.returned, plain!.liquidated]);
  assert.ok(capped!.leverageUsed < 2 && capped!.leverageUsed > 1.5, String(capped!.leverageUsed));
});

test("the insurance fund pays losses from its income until it runs dry, LPs bear the rest (P1-05)", () => {
  const flows = [
    { t: 1, lpFees: 1, penalty: 2, unpaid: 0 },
    { t: 2, lpFees: 0, penalty: 0, unpaid: 0.6 },
    { t: 3, lpFees: 0, penalty: 0, unpaid: 1 },
  ];
  const r = runFund(flows, 0.1, 0.5);
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-12, `${a} != ${b}`);
  close(r.inflow * 3, 1.1);
  close(r.unpaid * 3, 1.6);
  close(r.drawn * 3, 1.1);
  close(r.lpBorne * 3, 0.5);
  close(r.end, 0);
  assert.equal(r.short, 1);
  close(r.worstShare, 1 / 0.5);
});
