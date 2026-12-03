import { PRICE_SCALE } from "./constants";

export type BookLevel = { price: number; size: number };

export type SizeQuote = {
  impact: number;
  average: number;
  withinDepth: boolean;
  withinLimit: boolean;
};

const EPS = 1e-9;

export function sortedBids(levels: readonly BookLevel[]): BookLevel[] {
  return levels.filter((l) => l.size > 0 && l.price > 0 && l.price < 1).sort((a, b) => b.price - a.price);
}

export function depthShares(bids: readonly BookLevel[]): number {
  return bids.reduce((s, l) => s + l.size, 0);
}

export function sharesForProceeds(bids: readonly BookLevel[], usd: number): number | null {
  let proceeds = 0;
  let shares = 0;
  for (const l of bids) {
    const remaining = usd - proceeds;
    if (remaining <= EPS) break;
    const take = Math.min(l.size, remaining / l.price);
    proceeds += take * l.price;
    shares += take;
  }
  return proceeds >= usd - 1e-6 && shares > 0 ? shares : null;
}

export function beyondDepthPrice(bids: readonly BookLevel[], maxDiscount: number): number {
  const worst = bids[bids.length - 1]?.price ?? 0;
  return Math.max(0, worst - maxDiscount);
}

export function averageSellPrice(bids: readonly BookLevel[], shares: number, beyondPrice: number): number {
  if (shares <= EPS) return bids[0]?.price ?? beyondPrice;
  let left = shares;
  let proceeds = 0;
  for (const l of bids) {
    if (left <= EPS) break;
    const take = Math.min(l.size, left);
    proceeds += take * l.price;
    left -= take;
  }
  if (left > EPS) proceeds += left * beyondPrice;
  return proceeds / shares;
}

export function sizeQuote(bids: readonly BookLevel[], refUsd: number, shares: number, maxDiscount: number): SizeQuote | null {
  const best = bids[0]?.price;
  const ref = sharesForProceeds(bids, refUsd);
  if (best === undefined || ref === null) return null;
  const beyond = beyondDepthPrice(bids, maxDiscount);
  const refAverage = averageSellPrice(bids, ref, beyond);
  const average = averageSellPrice(bids, Math.max(shares, ref), beyond);
  return {
    impact: Math.max(0, refAverage - average),
    average,
    withinDepth: shares <= depthShares(bids) + EPS,
    withinLimit: best - average <= maxDiscount + EPS,
  };
}

export function maxSharesWithin(bids: readonly BookLevel[], maxDiscount: number): number {
  const best = bids[0]?.price;
  if (best === undefined) return 0;
  const target = best - maxDiscount;
  let shares = 0;
  let proceeds = 0;
  for (const l of bids) {
    const room = l.price >= target - EPS ? Infinity : (proceeds - target * shares) / (target - l.price);
    if (room >= l.size) {
      shares += l.size;
      proceeds += l.size * l.price;
      continue;
    }
    return shares + Math.max(0, room);
  }
  return shares;
}

export function impactToPrice(impact: number): bigint {
  if (impact <= 0) return 0n;
  return BigInt(Math.ceil(impact * Number(PRICE_SCALE) - 1e-6));
}

export function sizedPrice(kind: "open" | "close", base: bigint, impact: number): bigint {
  const delta = impactToPrice(impact);
  if (kind === "open") return base + delta < PRICE_SCALE ? base + delta : PRICE_SCALE - 1n;
  return base - delta > 0n ? base - delta : 1n;
}
