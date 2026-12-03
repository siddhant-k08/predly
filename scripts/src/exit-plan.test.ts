import assert from "node:assert/strict";
import { test } from "node:test";
import { MarketStatus, type Market, type Position } from "@solpred/sdk";
import { affectedPositions, voidRefund } from "./exit-plan";

const market = (address: string, source: number, closeTs: number) => ({
  address,
  data: { source, sourceId: address, status: MarketStatus.Active, closeTs: BigInt(closeTs), reduceOnlyTs: BigInt(closeTs - 600) } as unknown as Market,
});
const position = (address: string, market: string, outcome: number, margin: bigint, openFee: bigint, holdingFeePaid: bigint) => ({
  address,
  data: {
    owner: "owner",
    market,
    outcome,
    shares: 100_000_000n,
    entryPrice: 400_000n,
    margin,
    openFee,
    holdingFeePaid,
    maxPayout: 60_000_000n,
    leverageBps: 20_000,
    openedTs: 100n,
  } as unknown as Position,
});

test("a void refunds the margin plus every fee paid, capped by what the pool can refund", () => {
  const p = { margin: 50_000_000n, openFee: 400_000n, holdingFeePaid: 100_000n, maxPayout: 60_000_000n };
  assert.equal(voidRefund(p, 1_000_000_000n, 100_000_000n), 50_500_000n);
  assert.equal(voidRefund(p, 100_000_000n, 159_800_000n), 50_200_000n);
});

test("only positions on paused sources are affected, ordered by close", () => {
  const markets = [market("late", 1, 9_000), market("soon", 1, 5_000), market("other", 0, 1_000)];
  const positions = [position("a", "late", 0, 10_000_000n, 1n, 2n), position("b", "soon", 1, 20_000_000n, 3n, 0n), position("c", "other", 0, 5n, 0n, 0n)];
  const out = affectedPositions(markets, positions, (s) => s === 1, { lpAssets: 1_000_000_000n, reserved: 0n }, 1_000);
  assert.deepEqual(out.map((a) => a.position), ["b", "a"]);
  assert.equal(out[0]!.outcome, "NO");
  assert.equal(out[0]!.paidIn, 20_000_003n);
  assert.equal(out[1]!.voidRefund, 10_000_003n);
  assert.equal(out[1]!.phase, "Active");
});
