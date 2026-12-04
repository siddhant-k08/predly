import { maxSharesWithin, PRICE_SCALE, sizedPrice, sizeQuote } from "@solpred/sdk";

export type Level = { price: number; size: number };

export type MarkConfig = {
  notionalUsd: number;
  maxSpread: number;
  minOpenPrice: number;
  maxOpenPrice: number;
  maxMarkDiscount: number;
};

export type OutcomeMark = {
  mark: bigint | null;
  rawMark: bigint | null;
  bestBid: number | null;
  bestAsk: number | null;
  spread: number | null;
  bidDepthUsd: number;
  tradable: boolean;
  openable: boolean;
  reason?: string;
  bids?: Level[];
};

export function sortBidsDesc(levels: Level[]): Level[] {
  return levels.filter((l) => l.size > 0 && l.price > 0 && l.price < 1).sort((a, b) => b.price - a.price);
}

export function computeOutcomeMark(bids: Level[], oppositeBids: Level[], cfg: MarkConfig): OutcomeMark {
  const book = sortBidsDesc(bids);
  const other = sortBidsDesc(oppositeBids);
  const bestBid = book[0]?.price ?? null;
  const bestAsk = other[0] ? 1 - other[0].price : null;
  const spread = bestBid !== null && bestAsk !== null ? Math.max(0, bestAsk - bestBid) : null;
  const bidDepthUsd = book.reduce((s, l) => s + l.price * l.size, 0);

  let proceeds = 0;
  let contracts = 0;
  for (const l of book) {
    const remaining = cfg.notionalUsd - proceeds;
    if (remaining <= 1e-9) break;
    const take = Math.min(l.size, remaining / l.price);
    proceeds += take * l.price;
    contracts += take;
  }
  const filled = proceeds >= cfg.notionalUsd - 1e-6 && contracts > 0;
  if (!filled) {
    return {
      mark: null, rawMark: null, bestBid, bestAsk, spread, bidDepthUsd, tradable: false, openable: false, bids: book,
      reason: `book holds $${bidDepthUsd.toFixed(0)} of bids, needs $${cfg.notionalUsd}`,
    };
  }
  const markNum = Math.floor((proceeds / contracts) * Number(PRICE_SCALE) + 1e-6);
  const mark = BigInt(Math.max(0, Math.min(Number(PRICE_SCALE), markNum)));
  const p = Number(mark) / Number(PRICE_SCALE);
  let reason: string | undefined;
  if (spread === null) reason = "no asks";
  else if (spread > cfg.maxSpread + 1e-9) reason = `spread ${(spread * 100).toFixed(1)}c > ${(cfg.maxSpread * 100).toFixed(1)}c`;
  else if (p < cfg.minOpenPrice || p > cfg.maxOpenPrice) reason = `price ${p.toFixed(3)} outside ${cfg.minOpenPrice}-${cfg.maxOpenPrice}`;
  else if (bestBid !== null && bestBid - p > cfg.maxMarkDiscount + 1e-9)
    reason = `thin book: selling $${cfg.notionalUsd} averages ${((bestBid - p) * 100).toFixed(1)}c below the best bid (max ${(cfg.maxMarkDiscount * 100).toFixed(1)}c)`;
  return { mark, rawMark: mark, bestBid, bestAsk, spread, bidDepthUsd, tradable: true, openable: !reason, reason, bids: book };
}

export function computeMarks(yesBids: Level[], noBids: Level[], cfg: MarkConfig): [OutcomeMark, OutcomeMark] {
  return [computeOutcomeMark(yesBids, noBids, cfg), computeOutcomeMark(noBids, yesBids, cfg)];
}

export type TierRule = { tier: number; minDepthUsd: number; maxSpread: number };

export const TIER_RULES: readonly TierRule[] = [
  { tier: 1, minDepthUsd: 5_000, maxSpread: 0.01 },
  { tier: 2, minDepthUsd: 1_000, maxSpread: 0.03 },
  { tier: 3, minDepthUsd: 0, maxSpread: 1 },
];

export function tierFor(yes: OutcomeMark, no: OutcomeMark, set: readonly number[], rules: readonly TierRule[] = TIER_RULES): number {
  const depth = Math.min(yes.bidDepthUsd, no.bidDepthUsd);
  const spread = Math.max(yes.spread ?? 1, no.spread ?? 1);
  return rules.find((r) => set.includes(r.tier) && depth >= r.minDepthUsd && spread <= r.maxSpread + 1e-9)?.tier ?? 0;
}

export type SizingConfig = { notionalUsd: number; maxMarkDiscount: number };

export function maxOpenNotionalUsd(m: OutcomeMark, openPrice: bigint | null, cfg: SizingConfig): number | null {
  if (!m.bids || openPrice === null) return null;
  const shares = maxSharesWithin(m.bids, cfg.maxMarkDiscount);
  const q = sizeQuote(m.bids, cfg.notionalUsd, shares, cfg.maxMarkDiscount);
  if (!q) return null;
  return Math.floor((shares * Number(sizedPrice("open", openPrice, q.impact))) / Number(PRICE_SCALE));
}
