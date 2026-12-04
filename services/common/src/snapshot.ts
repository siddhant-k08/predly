import { SourcePhase, sourcePhaseOf } from "@solpred/sdk";

export type MarkEntry = {
  status: string;
  riskTier?: number;
  priceTs: number;
  stale?: boolean;
  yes: { mark: string | null; index?: string | null; tradable: boolean };
  no: { mark: string | null; index?: string | null; tradable: boolean };
  source?: { status: string | null; result: number | null };
  paused?: string | null;
};

export type Snapshot = { mark: [bigint, bigint]; index: [bigint, bigint]; priceTs: bigint; phase: SourcePhase };

const price = (v: string | null | undefined) => (v ? BigInt(v) : 0n);

export function snapshotFrom(entry: MarkEntry): Snapshot {
  return {
    mark: [price(entry.yes.mark), price(entry.no.mark)],
    index: [price(entry.yes.index ?? entry.yes.mark), price(entry.no.index ?? entry.no.mark)],
    priceTs: BigInt(entry.priceTs),
    phase: sourcePhaseOf(entry.source?.status ?? "open", entry.source?.result),
  };
}
