import { isTradingPhase } from "@solpred/sdk";
import type { MarketDto, MarketStatusName } from "./types";

const LABEL: Record<MarketStatusName, string> = {
  Active: "Open",
  ReduceOnly: "Reduce-only",
  Closed: "Awaiting result",
  Settling: "Paying out",
  Settled: "Resolved",
  Voided: "Voided",
};

export function phaseLabel(s: MarketStatusName): string {
  return LABEL[s] ?? s;
}

export function isTrading(m: MarketDto | undefined): boolean {
  return m !== undefined && isTradingPhase(m.status);
}

export function isResolved(m: MarketDto | undefined): boolean {
  return m?.status === "Settling" || m?.status === "Settled";
}
