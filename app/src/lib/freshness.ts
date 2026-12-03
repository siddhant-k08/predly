import { priceFreshness, SOURCE_NAMES, stalePriceMessage } from "@solpred/sdk";
import { isTrading } from "./phase";
import type { MarketDto } from "./types";

export type MarketFreshness = { stale: boolean; message: (action: "open" | "close") => string };

export function marketFreshness(market: MarketDto | undefined, ttlSecs: number | undefined, now: number): MarketFreshness {
  const f = priceFreshness(market?.priceTs, ttlSecs ?? 20, now);
  const source = (market && SOURCE_NAMES[market.source]) ?? "the source";
  return {
    stale: isTrading(market) && !market!.paused && (market!.stale === true || f.stale),
    message: (action) => stalePriceMessage(source, f.ageSecs, action),
  };
}

/** Advance the server-reported age by time spent in the browser cache. */
export function stalePortfolioMark(
  market: Pick<MarketDto, "priceTs" | "priceAgeSecs" | "stale">,
  ttlSecs: number,
  receivedAtMs: number,
  nowSecs: number,
  refreshFailed: boolean,
): boolean {
  if (refreshFailed || market.stale || market.priceTs == null) return true;
  if (market.priceAgeSecs == null) return priceFreshness(market.priceTs, ttlSecs, nowSecs).stale;
  const cachedSecs = Math.max(0, Math.floor(nowSecs - receivedAtMs / 1000));
  return market.priceAgeSecs + cachedSecs > ttlSecs;
}
