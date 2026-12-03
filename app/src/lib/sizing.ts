import { sizedPrice, sizeQuote } from "@solpred/sdk";
import type { OutcomeMarkDto } from "./types";

export type SizedPrice = { price: bigint; impact: bigint; tooLarge: boolean };

export function priceForSize(
  kind: "open" | "close",
  side: OutcomeMarkDto | undefined,
  base: bigint | null,
  shares: bigint,
  refUsd: number | undefined,
  maxDiscount: number | undefined,
): SizedPrice | null {
  if (!side?.bids?.length || base === null || refUsd === undefined || maxDiscount === undefined) return null;
  const q = sizeQuote(side.bids.map(([price, size]) => ({ price, size })), refUsd, Number(shares) / 1e6, maxDiscount);
  if (!q) return null;
  const price = sizedPrice(kind, base, q.impact);
  return { price, impact: kind === "open" ? price - base : base - price, tooLarge: kind === "open" && (!q.withinDepth || !q.withinLimit) };
}
