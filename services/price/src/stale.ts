export type LiveView = {
  onchain: { sourceId: string; status: number; reduceOnlyTs: bigint };
  marks?: { priceTs: number };
};

export function stalePriceProblem(views: readonly LiveView[], nowSecs: number, thresholdSecs: number, activeStatus = 0): string | null {
  const stale = views.filter(
    (v) => v.onchain.status === activeStatus && BigInt(Math.floor(nowSecs)) < v.onchain.reduceOnlyTs && (!v.marks || nowSecs - v.marks.priceTs > thresholdSecs),
  );
  if (stale.length === 0) return null;
  const ids = stale.slice(0, 5).map((v) => v.onchain.sourceId).join(", ");
  return `${stale.length} live market${stale.length === 1 ? "" : "s"} without a fresh price for over ${thresholdSecs}s (${ids}${stale.length > 5 ? ", ..." : ""}); new positions there are refused until prices return`;
}
