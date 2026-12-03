import type { PoolSnapshot } from "@solpred/sdk";

export const POOL_SNAPSHOT_ATTEMPTS = 3;
export const POOL_VALUATION_WORK = "pool valuation";

export type PoolTotals = Pick<PoolSnapshot, "lpAssets" | "reserved" | "totalMargin" | "openPositions" | "lpSupply" | "vaultBalance">;
export type PositionTotals = { margin: bigint; maxPayout: bigint };

export function samePoolState(a: PoolTotals, b: PoolTotals): boolean {
  return (
    a.lpAssets === b.lpAssets &&
    a.reserved === b.reserved &&
    a.totalMargin === b.totalMargin &&
    BigInt(a.openPositions) === BigInt(b.openPositions) &&
    a.lpSupply === b.lpSupply &&
    a.vaultBalance === b.vaultBalance
  );
}

export function reconcilesWithPositions(pool: PoolTotals, positions: readonly PositionTotals[]): boolean {
  let margin = 0n;
  let reserved = 0n;
  for (const p of positions) {
    margin += p.margin;
    reserved += p.maxPayout;
  }
  return BigInt(positions.length) === BigInt(pool.openPositions) && margin === pool.totalMargin && reserved === pool.reserved;
}
