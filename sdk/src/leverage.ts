import { BPS } from "./constants";
import * as vaultMath from "./math";

export type EntryMarginConfig = {
  maxLeverageBps: number | bigint;
  entryMarginBps: number | bigint;
  marginSteps: readonly vaultMath.MarginStepLike[];
  oiMarginStartBps: number | bigint;
  oiMarginAddonBps: number | bigint;
  marketCapBps: number | bigint;
  openFeeBps: number | bigint;
};

export type EntryMarginMarket = { closeTs: number | bigint | string; reserved: number | bigint | string };

const secs = (now: number | bigint) => (typeof now === "bigint" ? now : BigInt(Math.floor(now)));

export function leverageForMarginBps(marginBps: bigint, maxLeverageBps: number | bigint): bigint {
  const max = BigInt(maxLeverageBps);
  if (marginBps <= 0n) return max;
  const lev = (BPS * BPS) / marginBps;
  return lev < max ? lev : max;
}

export function timeMarginBps(cfg: EntryMarginConfig, closeTs: number | bigint | string, nowSecs: number | bigint): bigint {
  const toClose = BigInt(closeTs) - secs(nowSecs);
  return vaultMath.entryMarginParts(BigInt(cfg.entryMarginBps), cfg.marginSteps, toClose, 0n, 0n, 0n, 1n).timeBps;
}

export function maxLeverageBpsAt(cfg: EntryMarginConfig, closeTs: number | bigint | string, nowSecs: number | bigint): number {
  return Number(leverageForMarginBps(timeMarginBps(cfg, closeTs, nowSecs), cfg.maxLeverageBps));
}

export type EntryRequirement = vaultMath.EntryMarginParts & {
  ok: boolean;
};

export function entryRequirement(
  cfg: EntryMarginConfig,
  market: EntryMarginMarket,
  lpAssets: bigint,
  nowSecs: number | bigint,
  marginIn: bigint,
  leverageBps: bigint,
  price: bigint,
): EntryRequirement {
  const o = vaultMath.openAmounts(marginIn, leverageBps, price, BigInt(cfg.openFeeBps));
  const cap = vaultMath.mulDivFloor(lpAssets, BigInt(cfg.marketCapBps), BPS);
  const parts = vaultMath.entryMarginParts(
    BigInt(cfg.entryMarginBps),
    cfg.marginSteps,
    BigInt(market.closeTs) - secs(nowSecs),
    BigInt(cfg.oiMarginStartBps),
    BigInt(cfg.oiMarginAddonBps),
    BigInt(market.reserved) + o.maxPayout,
    cap,
  );
  return { ...parts, ok: marginIn * BPS >= o.notional * parts.totalBps };
}

export function maxEntryLeverageBps(
  steps: readonly bigint[],
  cfg: EntryMarginConfig,
  market: EntryMarginMarket,
  lpAssets: bigint,
  nowSecs: number | bigint,
  marginIn: bigint,
  price: bigint,
): bigint | null {
  let best: bigint | null = null;
  for (const lev of steps) {
    if (lev > BigInt(cfg.maxLeverageBps)) continue;
    try {
      if (entryRequirement(cfg, market, lpAssets, nowSecs, marginIn, lev, price).ok && (best === null || lev > best)) best = lev;
    } catch {
    }
  }
  return best;
}

export function untilClose(closeTs: number | bigint | string, nowSecs: number | bigint): string {
  const s = Number(BigInt(closeTs) - secs(nowSecs));
  if (s < 3_600) return `${Math.max(1, Math.ceil(s / 60))} min`;
  if (s < 86_400) return `${Math.floor(s / 3_600)} h`;
  const d = Math.floor(s / 86_400);
  return `${d} day${d === 1 ? "" : "s"}`;
}

export function entryMarginReason(
  r: vaultMath.EntryMarginParts,
  cfg: EntryMarginConfig,
  closeTs: number | bigint | string,
  nowSecs: number | bigint,
): string {
  const why: string[] = [];
  if (r.timeBps > BigInt(cfg.entryMarginBps)) why.push(`the market closes in ${untilClose(closeTs, nowSecs)}`);
  if (r.addonBps > 0n) why.push(`its exposure cap is ${Number(r.usedBps) / 100}% used`);
  return why.join(", and ");
}
