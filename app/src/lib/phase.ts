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

export type SideResult = "won" | "lost" | "void";

export function sideResult(m: Pick<MarketDto, "status" | "winningOutcome"> | undefined, outcome: 0 | 1): SideResult | null {
  if (!m) return null;
  if (m.status === "Voided") return "void";
  if ((m.status === "Settling" || m.status === "Settled") && (m.winningOutcome === 0 || m.winningOutcome === 1)) return m.winningOutcome === outcome ? "won" : "lost";
  return null;
}

export const RESULT_PRICE: Record<SideResult, string> = { won: "100¢", lost: "0¢", void: "Void" };
