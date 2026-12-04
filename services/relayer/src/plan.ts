import { MarketStatus } from "@solpred/sdk";

export type SourceInfo = { status: string; result?: number };

export type SyncAction =
  | { kind: "resolve"; close: boolean; winningOutcome: number }
  | { kind: "void" }
  | { kind: "close" }
  | null;

type MarketLike = { status: MarketStatus; openPositions: number; settleDeadline: bigint };

export function needsSync(status: MarketStatus): boolean {
  return status === MarketStatus.Active || status === MarketStatus.Closed;
}

export function syncAction(status: MarketStatus, info: SourceInfo): SyncAction {
  if (!needsSync(status)) return null;
  if (info.status === "resolved" && (info.result === 0 || info.result === 1)) {
    return { kind: "resolve", close: status === MarketStatus.Active, winningOutcome: info.result };
  }
  if (info.status === "voided") return { kind: "void" };
  if (info.status === "closed" && status === MarketStatus.Active) return { kind: "close" };
  return null;
}

export type PausedAction = "freeze" | "void" | "wait" | null;

export function pausedAction(m: { status: MarketStatus; openPositions: number; closeTs: bigint }, nowSecs: number): PausedAction {
  if (!needsSync(m.status)) return null;
  if (m.openPositions > 0) return "freeze";
  return nowSecs >= Number(m.closeTs) ? "void" : "wait";
}

export function needsSettlement(m: MarketLike): boolean {
  return (m.status === MarketStatus.Settling || m.status === MarketStatus.Voided) && m.openPositions > 0;
}

export function secondsPastSettlingWindow(m: MarketLike, nowSecs: number): number | null {
  if (m.status !== MarketStatus.Settling || m.openPositions === 0) return null;
  const late = nowSecs - Number(m.settleDeadline);
  return late > 0 ? late : null;
}

export function earlierReduceOnly(
  m: { status: MarketStatus; closeTs: bigint; reduceOnlyTs: bigint },
  source: { status: string; closeTime: number },
  nowSecs: number,
  leadSecs: number,
): bigint | null {
  if (m.status !== MarketStatus.Active || source.status === "paused") return null;
  const now = BigInt(Math.floor(nowSecs));
  let to: bigint;
  if (source.status !== "open" && source.status !== "upcoming") {
    to = now;
  } else {
    const sourceClose = BigInt(source.closeTime);
    if (sourceClose >= m.closeTs) return null;
    to = sourceClose - BigInt(leadSecs);
  }
  if (to < now) to = now;
  return to < m.reduceOnlyTs ? to : null;
}

export function freezeMode(
  m: { status: MarketStatus; closingFrozenAt: bigint; atRiskPositions: number },
  sourceStatus: string,
): "push" | "existing" | null {
  if (m.closingFrozenAt > 0n || m.atRiskPositions === 0) return null;
  if (m.status !== MarketStatus.Active && m.status !== MarketStatus.Closed) return null;
  if (sourceStatus === "closed") return "push";
  if (sourceStatus === "resolved") return "existing";
  return null;
}

export class FailureStreaks {
  private readonly streaks = new Map<string, { count: number; error: string }>();

  record(key: string, error: string | null): void {
    if (error === null) this.streaks.delete(key);
    else this.streaks.set(key, { count: (this.streaks.get(key)?.count ?? 0) + 1, error });
  }

  keepOnly(keys: ReadonlySet<string>): void {
    for (const key of [...this.streaks.keys()]) if (!keys.has(key)) this.streaks.delete(key);
  }

  atLeast(count: number): { key: string; count: number; error: string }[] {
    return [...this.streaks].filter(([, s]) => s.count >= count).map(([key, s]) => ({ key, ...s }));
  }
}

export function closingMarksProblem(snap: { mark: readonly [bigint, bigint]; priceTs: bigint }, nowSecs: number, maxAgeSecs: number): string | null {
  if (snap.mark[0] <= 0n || snap.mark[1] <= 0n) return "a side has no mark above 0";
  const age = Math.floor(nowSecs) - Number(snap.priceTs);
  return age > maxAgeSecs ? `the marks are ${age}s old, over the ${maxAgeSecs}s the program accepts` : null;
}
