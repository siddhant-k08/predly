import assert from "node:assert/strict";
import { test } from "node:test";
import { MarketStatus, type Market, type Pool, type Position } from "@solpred/sdk";
import type { Address } from "@solana/kit";
import { reconcile } from "./reconcile-reserves";

const UPGRADE = 1_000;
const NOW = 2_000;
const market = (address: string, reserved: bigint, sideReserved: [bigint, bigint], openPositions: number, status = MarketStatus.Active) => ({
  address: address as Address,
  data: { sourceId: address, status, reduceOnlyTs: 5_000n, closeTs: 6_000n, reserved, sideReserved, openPositions } as unknown as Market,
});
const position = (address: string, market: string, outcome: number, maxPayout: bigint, openedTs: number) => ({
  address: address as Address,
  data: { market, outcome, maxPayout, openedTs: BigInt(openedTs) } as unknown as Position,
});

test("positions opened before the upgrade show as a side shortfall while totals match", () => {
  const r = reconcile(
    [market("m1", 300n, [0n, 0n], 2), market("m2", 50n, [50n, 0n], 1), market("empty", 0n, [0n, 0n], 0)],
    [position("p1", "m1", 0, 100n, 500), position("p2", "m1", 1, 200n, 900), position("p3", "m2", 0, 50n, 1_500)],
    { reserved: 350n, openPositions: 3n } as unknown as Pool,
    UPGRADE,
    NOW,
  );
  assert.equal(r.pool?.matches, true);
  const by = (id: string) => r.markets.find((m) => m.sourceId === id);
  const [m1, m2, empty] = [by("m1"), by("m2"), by("empty")];
  assert.equal(m1!.totalMatches, true);
  assert.equal(m1!.sidesMatch, false);
  assert.deepEqual(m1!.sideShortfall, { yes: 100n, no: 200n });
  assert.equal(m1!.actual.yes.preUpgrade, 1);
  assert.equal(m1!.actual.no.preUpgradeReserve, 200n);
  assert.equal(m2!.sidesMatch, true);
  assert.equal(m2!.actual.yes.preUpgrade, 0);
  assert.equal(empty!.sidesMatch, true);
});

test("a total that disagrees with the positions is flagged, and finished markets without positions are left out", () => {
  const r = reconcile(
    [market("m1", 120n, [120n, 0n], 1), market("done", 0n, [0n, 0n], 0, MarketStatus.Settled)],
    [position("p1", "m1", 0, 100n, 1_500)],
    { reserved: 120n, openPositions: 1n } as unknown as Pool,
    UPGRADE,
    NOW,
  );
  assert.equal(r.markets.length, 1);
  assert.equal(r.markets[0]!.totalMatches, false);
  assert.equal(r.pool?.matches, false);
});

test("a market past its reduce-only time reads as reduce-only", () => {
  const r = reconcile([market("m1", 0n, [0n, 0n], 0)], [], null, UPGRADE, 5_500);
  assert.equal(r.markets[0]!.phase, "ReduceOnly");
});
