import {
  combineCodec,
  getEnumDecoder,
  getEnumEncoder,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
} from "@solana/kit";

export enum MarketStatus {
  Active,
  ReduceOnly,
  Closed,
  Settling,
  Settled,
  Voided,
}

export type MarketStatusArgs = MarketStatus;

export function getMarketStatusEncoder(): FixedSizeEncoder<MarketStatusArgs> {
  return getEnumEncoder(MarketStatus);
}

export function getMarketStatusDecoder(): FixedSizeDecoder<MarketStatus> {
  return getEnumDecoder(MarketStatus);
}

export function getMarketStatusCodec(): FixedSizeCodec<
  MarketStatusArgs,
  MarketStatus
> {
  return combineCodec(getMarketStatusEncoder(), getMarketStatusDecoder());
}
