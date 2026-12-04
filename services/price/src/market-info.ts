import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SourceMarketInfo } from "@solpred/common";
import { MarketStatus } from "@solpred/sdk";

export const INFO_MAX_AGE_MS = 60_000;

export const finished = (status: MarketStatus) => status === MarketStatus.Settled || status === MarketStatus.Voided;

export function needsInfo(m: { status: MarketStatus; info?: SourceMarketInfo; infoAt?: number; kept: boolean }, now: number): boolean {
  if (finished(m.status)) return !m.kept;
  return !m.info || now - (m.infoAt ?? 0) > INFO_MAX_AGE_MS;
}

export class MarketInfoStore {
  private readonly entries = new Map<string, SourceMarketInfo>();

  constructor(private readonly file?: string) {
    if (!file) return;
    mkdirSync(path.dirname(file), { recursive: true });
    if (!existsSync(file)) return;
    try {
      for (const [market, info] of Object.entries(JSON.parse(readFileSync(file, "utf8")) as Record<string, SourceMarketInfo>)) this.entries.set(market, info);
    } catch {
      this.entries.clear();
    }
  }

  get(market: string): SourceMarketInfo | undefined {
    return this.entries.get(market);
  }

  keep(market: string, info: SourceMarketInfo): void {
    this.entries.set(market, info);
    if (!this.file) return;
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.entries)));
    renameSync(tmp, this.file);
  }
}

export function tradingEnded(m: { closeTs: bigint }, sourceStatus: string | undefined, nowSecs: number): boolean {
  return nowSecs >= Number(m.closeTs) || sourceStatus === "closed" || sourceStatus === "resolved" || sourceStatus === "voided";
}
