import { PRICE_SCALE, vaultMath } from "@solpred/sdk";

export const DELEVERAGE_TOLERANCE_BPS = 9_950n;

export type PositionLike = { margin: bigint; shares: bigint; entryPrice: bigint; notional: bigint; lastFeeTs: bigint };

export function needsDeleverage(p: PositionLike, holdingFeeBpsPerDay: bigint, nowSecs: bigint): boolean {
  const fee = vaultMath.holdingFee(p.notional, holdingFeeBpsPerDay, p.lastFeeTs, nowSecs);
  const marginAfterFee = p.margin > fee ? p.margin - fee : 0n;
  const cost = vaultMath.mulDivCeil(p.shares, p.entryPrice, PRICE_SCALE);
  return marginAfterFee * 10_000n < cost * DELEVERAGE_TOLERANCE_BPS;
}

export function shouldCut(p: PositionLike, mark: bigint, holdingFeeBpsPerDay: bigint, nowSecs: bigint): boolean {
  if (mark <= 0n || !needsDeleverage(p, holdingFeeBpsPerDay, nowSecs)) return false;
  const fee = vaultMath.holdingFee(p.notional, holdingFeeBpsPerDay, p.lastFeeTs, nowSecs);
  return vaultMath.equity(p.margin, vaultMath.pnl(p.shares, p.entryPrice, mark), fee) > 0n;
}

export function mayLiquidate(phase: string | undefined, equity: bigint): boolean {
  return phase !== "ReduceOnly" || equity <= 0n;
}
