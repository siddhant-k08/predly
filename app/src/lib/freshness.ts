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
