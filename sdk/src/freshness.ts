export type Freshness = {
  stale: boolean;
  ageSecs: number | null;
};

export function priceFreshness(
  priceTs: number | null | undefined,
  maxAgeSecs: number,
  nowSecs: number = Date.now() / 1000,
): Freshness {
  if (priceTs === null || priceTs === undefined || priceTs <= 0) return { stale: true, ageSecs: null };
  const ageSecs = Math.max(0, Math.floor(nowSecs - priceTs));
  return { stale: ageSecs > maxAgeSecs, ageSecs };
}

function formatAge(secs: number): string {
  if (secs < 120) return `${secs}s`;
  if (secs < 7_200) return `${Math.floor(secs / 60)} min`;
  return `${Math.floor(secs / 3_600)} h`;
}

export function stalePriceMessage(source: string, ageSecs: number | null, action: "open" | "close" | "trade"): string {
  const what =
    action === "open" ? "New positions are paused" : action === "close" ? "Closing needs a live price" : "Trading needs a live price";
  const why =
    ageSecs === null ? `no live price from ${source} yet` : `${source} prices have not updated for ${formatAge(ageSecs)}`;
  return `${what}: ${why}. This clears on its own when ${source} responds again.`;
}
