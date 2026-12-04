import { getBase64Encoder, type Address } from "@solana/kit";
import {
  identifyVaultEvent,
  parseConfigUpdatedEvent,
  parseReduceOnlyMovedEvent,
  parseClosingSnapshotFrozenEvent,
  parseClosingProcessedEvent,
  parseFaucetMintedEvent,
  parseInsuranceDrawnEvent,
  parseKeeperRewardedEvent,
  parseMarketTierSetEvent,
  parseRiskTierSetEvent,
  parseLpDepositedEvent,
  parseLpWithdrawnEvent,
  parseMarginAddedEvent,
  parseMarketClosedEvent,
  parseMarketCreatedEvent,
  parseMarketResolvedEvent,
  parseMarketSettledEvent,
  parsePausedSetEvent,
  parsePositionClosedEvent,
  parsePositionDeleveragedEvent,
  parsePositionReducedEvent,
  parsePositionLiquidatedEvent,
  parsePositionOpenedEvent,
  parsePositionSettledEvent,
  parseProtocolFeesCollectedEvent,
  parseSnapshotPushedEvent,
  VAULT_PROGRAM_ADDRESS,
  VaultEvent,
  type ConfigUpdatedEvent,
  type ReduceOnlyMovedEvent,
  type ClosingSnapshotFrozenEvent,
  type ClosingProcessedEvent,
  type FaucetMintedEvent,
  type InsuranceDrawnEvent,
  type KeeperRewardedEvent,
  type MarketTierSetEvent,
  type RiskTierSetEvent,
  type LpDepositedEvent,
  type LpWithdrawnEvent,
  type MarginAddedEvent,
  type MarketClosedEvent,
  type MarketCreatedEvent,
  type MarketResolvedEvent,
  type MarketSettledEvent,
  type PausedSetEvent,
  type PositionClosedEvent,
  type PositionDeleveragedEvent,
  type PositionReducedEvent,
  type PositionLiquidatedEvent,
  type PositionOpenedEvent,
  type PositionSettledEvent,
  type ProtocolFeesCollectedEvent,
  type SnapshotPushedEvent,
} from "./generated";

export type VaultEventRecord =
  | { name: "ConfigUpdated"; data: ConfigUpdatedEvent }
  | { name: "ReduceOnlyMoved"; data: ReduceOnlyMovedEvent }
  | { name: "ClosingSnapshotFrozen"; data: ClosingSnapshotFrozenEvent }
  | { name: "ClosingProcessed"; data: ClosingProcessedEvent }
  | { name: "FaucetMinted"; data: FaucetMintedEvent }
  | { name: "InsuranceDrawn"; data: InsuranceDrawnEvent }
  | { name: "KeeperRewarded"; data: KeeperRewardedEvent }
  | { name: "MarketTierSet"; data: MarketTierSetEvent }
  | { name: "RiskTierSet"; data: RiskTierSetEvent }
  | { name: "LpDeposited"; data: LpDepositedEvent }
  | { name: "LpWithdrawn"; data: LpWithdrawnEvent }
  | { name: "MarginAdded"; data: MarginAddedEvent }
  | { name: "MarketClosed"; data: MarketClosedEvent }
  | { name: "MarketCreated"; data: MarketCreatedEvent }
  | { name: "MarketResolved"; data: MarketResolvedEvent }
  | { name: "MarketSettled"; data: MarketSettledEvent }
  | { name: "PausedSet"; data: PausedSetEvent }
  | { name: "PositionClosed"; data: PositionClosedEvent }
  | { name: "PositionDeleveraged"; data: PositionDeleveragedEvent }
  | { name: "PositionReduced"; data: PositionReducedEvent }
  | { name: "PositionLiquidated"; data: PositionLiquidatedEvent }
  | { name: "PositionOpened"; data: PositionOpenedEvent }
  | { name: "PositionSettled"; data: PositionSettledEvent }
  | { name: "ProtocolFeesCollected"; data: ProtocolFeesCollectedEvent }
  | { name: "SnapshotPushed"; data: SnapshotPushedEvent };

export type VaultEventName = VaultEventRecord["name"];

export function decodeVaultEvent(bytes: Uint8Array): VaultEventRecord | null {
  let kind: VaultEvent;
  try {
    kind = identifyVaultEvent(bytes);
  } catch {
    return null;
  }
  switch (kind) {
    case VaultEvent.ClosingProcessed:
      return { name: "ClosingProcessed", data: parseClosingProcessedEvent(bytes) };
    case VaultEvent.ClosingSnapshotFrozen:
      return { name: "ClosingSnapshotFrozen", data: parseClosingSnapshotFrozenEvent(bytes) };
    case VaultEvent.ReduceOnlyMoved:
      return { name: "ReduceOnlyMoved", data: parseReduceOnlyMovedEvent(bytes) };
    case VaultEvent.ConfigUpdated:
      return { name: "ConfigUpdated", data: parseConfigUpdatedEvent(bytes) };
    case VaultEvent.FaucetMinted:
      return { name: "FaucetMinted", data: parseFaucetMintedEvent(bytes) };
    case VaultEvent.LpDeposited:
      return { name: "LpDeposited", data: parseLpDepositedEvent(bytes) };
    case VaultEvent.LpWithdrawn:
      return { name: "LpWithdrawn", data: parseLpWithdrawnEvent(bytes) };
    case VaultEvent.InsuranceDrawn:
      return { name: "InsuranceDrawn", data: parseInsuranceDrawnEvent(bytes) };
    case VaultEvent.KeeperRewarded:
      return { name: "KeeperRewarded", data: parseKeeperRewardedEvent(bytes) };
    case VaultEvent.MarketTierSet:
      return { name: "MarketTierSet", data: parseMarketTierSetEvent(bytes) };
    case VaultEvent.RiskTierSet:
      return { name: "RiskTierSet", data: parseRiskTierSetEvent(bytes) };
    case VaultEvent.MarginAdded:
      return { name: "MarginAdded", data: parseMarginAddedEvent(bytes) };
    case VaultEvent.MarketClosed:
      return { name: "MarketClosed", data: parseMarketClosedEvent(bytes) };
    case VaultEvent.MarketCreated:
      return { name: "MarketCreated", data: parseMarketCreatedEvent(bytes) };
    case VaultEvent.MarketResolved:
      return { name: "MarketResolved", data: parseMarketResolvedEvent(bytes) };
    case VaultEvent.MarketSettled:
      return { name: "MarketSettled", data: parseMarketSettledEvent(bytes) };
    case VaultEvent.PausedSet:
      return { name: "PausedSet", data: parsePausedSetEvent(bytes) };
    case VaultEvent.PositionClosed:
      return { name: "PositionClosed", data: parsePositionClosedEvent(bytes) };
    case VaultEvent.PositionDeleveraged:
      return { name: "PositionDeleveraged", data: parsePositionDeleveragedEvent(bytes) };
    case VaultEvent.PositionReduced:
      return { name: "PositionReduced", data: parsePositionReducedEvent(bytes) };
    case VaultEvent.PositionLiquidated:
      return { name: "PositionLiquidated", data: parsePositionLiquidatedEvent(bytes) };
    case VaultEvent.PositionOpened:
      return { name: "PositionOpened", data: parsePositionOpenedEvent(bytes) };
    case VaultEvent.PositionSettled:
      return { name: "PositionSettled", data: parsePositionSettledEvent(bytes) };
    case VaultEvent.ProtocolFeesCollected:
      return { name: "ProtocolFeesCollected", data: parseProtocolFeesCollectedEvent(bytes) };
    case VaultEvent.SnapshotPushed:
      return { name: "SnapshotPushed", data: parseSnapshotPushedEvent(bytes) };
    default:
      return null;
  }
}

const INVOKE_RE = /^Program (\w+) invoke \[\d+\]$/;
const EXIT_RE = /^Program (\w+) (success|failed)/;
const DATA_PREFIX = "Program data: ";

export function parseVaultEvents(
  logs: readonly string[] | null | undefined,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): VaultEventRecord[] {
  if (!logs) return [];
  const stack: string[] = [];
  const out: VaultEventRecord[] = [];
  const b64 = getBase64Encoder();
  for (const line of logs) {
    const invoke = INVOKE_RE.exec(line);
    if (invoke) {
      stack.push(invoke[1]!);
      continue;
    }
    if (EXIT_RE.test(line)) {
      stack.pop();
      continue;
    }
    if (line.startsWith(DATA_PREFIX) && stack[stack.length - 1] === programAddress) {
      try {
        const bytes = b64.encode(line.slice(DATA_PREFIX.length)) as Uint8Array;
        const ev = decodeVaultEvent(bytes);
        if (ev) out.push(ev);
      } catch {
      }
    }
  }
  return out;
}
