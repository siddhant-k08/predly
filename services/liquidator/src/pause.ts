import type { MarkEntry } from "@solpred/common";
import { priceFreshness } from "@solpred/sdk";

export type { MarkEntry };

export type MarkUse =
  | { kind: "paused"; reason: string }
  | { kind: "untradable" }
  | { kind: "usable"; mark: bigint; priceTs: number };

export function markFor(entry: MarkEntry | undefined, outcome: number, ttlSecs: number, nowSecs: number): MarkUse {
  if (!entry) return { kind: "paused", reason: "no price yet" };
  if (entry.paused) return { kind: "paused", reason: "data rights" };
  const status = entry.source?.status;
  if (status === "resolved" || status === "voided") return { kind: "paused", reason: `source ${status}` };
  const fresh = priceFreshness(entry.priceTs, ttlSecs, nowSecs);
  if (entry.stale === true || fresh.stale) {
    return { kind: "paused", reason: fresh.ageSecs === null ? "no price yet" : `price ${fresh.ageSecs}s old` };
  }
  const side = outcome === 0 ? entry.yes : entry.no;
  if (!side.tradable || side.mark === null) return { kind: "untradable" };
  return { kind: "usable", mark: BigInt(side.mark), priceTs: entry.priceTs };
}

export class PauseLog {
  private readonly since = new Map<string, number>();

  update(market: string, paused: boolean, nowMs: number): { event: "paused" } | { event: "resumed"; pausedForSecs: number } | null {
    const started = this.since.get(market);
    if (paused) {
      if (started !== undefined) return null;
      this.since.set(market, nowMs);
      return { event: "paused" };
    }
    if (started === undefined) return null;
    this.since.delete(market);
    return { event: "resumed", pausedForSecs: Math.round((nowMs - started) / 1000) };
  }

  isPaused(market: string): boolean {
    return this.since.has(market);
  }

  retain(markets: ReadonlySet<string>): void {
    for (const m of this.since.keys()) if (!markets.has(m)) this.since.delete(m);
  }
}
