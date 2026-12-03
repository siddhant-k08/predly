import {
  combineCodec,
  containsBytes,
  fixEncoderSize,
  getAddressDecoder,
  getAddressEncoder,
  getBytesEncoder,
  getConstantDecoder,
  getConstantEncoder,
  getHiddenPrefixDecoder,
  getHiddenPrefixEncoder,
  getI64Decoder,
  getI64Encoder,
  getStructDecoder,
  getStructEncoder,
  getU32Decoder,
  getU32Encoder,
  getU8Decoder,
  getU8Encoder,
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  getMarketStatusDecoder,
  getMarketStatusEncoder,
  type MarketStatus,
  type MarketStatusArgs,
} from "../types";

export const MARKET_RESOLVED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([89, 67, 230, 95, 143, 106, 199, 202]);

export function getMarketResolvedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    MARKET_RESOLVED_EVENT_DISCRIMINATOR,
  );
}

export type MarketResolvedEvent = {
  market: Address;
  status: MarketStatus;
  winningOutcome: number;
  openPositions: number;
  settleDeadline: bigint;
  ts: bigint;
};

export type MarketResolvedEventArgs = {
  market: Address | HasAddress;
  status: MarketStatusArgs;
  winningOutcome: number;
  openPositions: number;
  settleDeadline: number | bigint;
  ts: number | bigint;
};

export function getMarketResolvedEventEncoder(): FixedSizeEncoder<MarketResolvedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["status", getMarketStatusEncoder()],
      ["winningOutcome", getU8Encoder()],
      ["openPositions", getU32Encoder()],
      ["settleDeadline", getI64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(MARKET_RESOLVED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketResolvedEventDecoder(): FixedSizeDecoder<MarketResolvedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["status", getMarketStatusDecoder()],
      ["winningOutcome", getU8Decoder()],
      ["openPositions", getU32Decoder()],
      ["settleDeadline", getI64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(MARKET_RESOLVED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketResolvedEventCodec(): FixedSizeCodec<
  MarketResolvedEventArgs,
  MarketResolvedEvent
> {
  return combineCodec(
    getMarketResolvedEventEncoder(),
    getMarketResolvedEventDecoder(),
  );
}

export function parseMarketResolvedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): MarketResolvedEvent {
  if (containsBytes(data, MARKET_RESOLVED_EVENT_DISCRIMINATOR, 0)) {
    return getMarketResolvedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "MarketResolvedEvent" event discriminators.',
  );
}
