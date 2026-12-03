import {
  combineCodec,
  getEnumDecoder,
  getEnumEncoder,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
} from "@solana/kit";

export enum SourcePhase {
  Upcoming,
  Open,
  Closed,
  ResolvedYes,
  ResolvedNo,
  Voided,
}

export type SourcePhaseArgs = SourcePhase;

export function getSourcePhaseEncoder(): FixedSizeEncoder<SourcePhaseArgs> {
  return getEnumEncoder(SourcePhase);
}

export function getSourcePhaseDecoder(): FixedSizeDecoder<SourcePhase> {
  return getEnumDecoder(SourcePhase);
}

export function getSourcePhaseCodec(): FixedSizeCodec<
  SourcePhaseArgs,
  SourcePhase
> {
  return combineCodec(getSourcePhaseEncoder(), getSourcePhaseDecoder());
}
