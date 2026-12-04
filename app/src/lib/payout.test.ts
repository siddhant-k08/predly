import assert from "node:assert/strict";
import { test } from "node:test";
import { PRICE_SCALE, vaultMath } from "@solpred/sdk";
import events from "./fixtures-cut-then-won.json";
import { estimatedWinPayout, payoutAfterCut } from "./payout";

const P = { profitFeeBps: 1000, protocolShareBps: 3000, holdingFeeBpsPerDay: 5 };
const [opened, cut, settled] = events.map((e) => e.data as unknown as Record<string, string | number | boolean>);
const n = (v: string | number | boolean | undefined) => BigInt(v as string);

test("a real devnet position opened at 3x, cut to 1x and then won is paid what the cut followed by settlement gives", () => {
  assert.deepEqual(events.map((e) => e.name), ["PositionOpened", "PositionDeleveraged", "PositionSettled"]);
  assert.equal(settled!.won, true);
  const o = { margin: n(opened!.margin), shares: n(opened!.shares), notional: n(opened!.notional), openFee: n(opened!.openFee) };
  const r = payoutAfterCut(o, n(opened!.entryPrice), P, { mark: n(cut!.markPrice), feeToCut: n(cut!.holdingFee), feeAfterCut: n(settled!.holdingFee) });
  assert.equal(r.sharesKept, n(cut!.sharesAfter));
  assert.equal(r.payout, n(settled!.payout));
  const heldAt3x = vaultMath.closeAmounts(o.margin, o.shares, n(opened!.entryPrice), PRICE_SCALE, 0n, 1000n, 3000n).toTrader;
  assert.ok(heldAt3x > r.payout, "the old row, which ignored the cut, overstated the payout");
});

test("the panel's estimate cuts a leveraged position at today's mark and leaves a 1x one whole", () => {
  const o = { margin: n(opened!.margin), shares: n(opened!.shares), notional: n(opened!.notional), openFee: n(opened!.openFee) };
  const at = { mark: n(cut!.markPrice), nowSecs: Number(opened!.ts), reduceOnlyTs: Number(cut!.ts), closeTs: Number(settled!.ts) };
  const estimate = estimatedWinPayout(o, n(opened!.entryPrice), P, at);
  assert.equal(estimate.cutTo1x, true);
  const real = n(settled!.payout);
  const diff = estimate.payout > real ? estimate.payout - real : real - estimate.payout;
  assert.ok(diff < 1_000n, `with the real cut price and times the estimate is within 0.001 of the real payout (off by ${diff})`);
  const oneX = vaultMath.openAmounts(n(opened!.marginIn), 10_000n, n(opened!.entryPrice), 10n);
  assert.equal(estimatedWinPayout(oneX, n(opened!.entryPrice), P, at).cutTo1x, false);
});
