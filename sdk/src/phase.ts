import { MarketStatus, SourcePhase } from "./generated";

export type PhaseName = "Active" | "ReduceOnly" | "Closed" | "Settling" | "Settled" | "Voided";

export function marketPhase(m: { status: MarketStatus; reduceOnlyTs: bigint }, nowSecs: number): MarketStatus {
  if (m.status === MarketStatus.Active && BigInt(Math.floor(nowSecs)) >= m.reduceOnlyTs) return MarketStatus.ReduceOnly;
  return m.status;
}

export function phaseName(status: MarketStatus): PhaseName {
  return MarketStatus[status] as PhaseName;
}

export function isTradingPhase(phase: MarketStatus | PhaseName): boolean {
  const name = typeof phase === "string" ? phase : phaseName(phase);
  return name === "Active" || name === "ReduceOnly";
}

export function sourcePhaseOf(status: string, result?: number | null): SourcePhase {
  switch (status) {
    case "upcoming":
      return SourcePhase.Upcoming;
    case "open":
      return SourcePhase.Open;
    case "resolved":
      if (result === 0) return SourcePhase.ResolvedYes;
      if (result === 1) return SourcePhase.ResolvedNo;
      return SourcePhase.Closed;
    case "voided":
      return SourcePhase.Voided;
    default:
      return SourcePhase.Closed;
  }
}

export function resultSnapshot(phase: SourcePhase): { mark: [bigint, bigint] } {
  if (phase === SourcePhase.ResolvedYes) return { mark: [1_000_000n, 0n] };
  if (phase === SourcePhase.ResolvedNo) return { mark: [0n, 1_000_000n] };
  return { mark: [0n, 0n] };
}
