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
  getU8Decoder,
  getU8Encoder,
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const MARKET_TIER_SET_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([60, 198, 136, 179, 201, 58, 147, 176]);

export function getMarketTierSetEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    MARKET_TIER_SET_EVENT_DISCRIMINATOR,
  );
}

export type MarketTierSetEvent = {
  market: Address;
  riskTier: number;
  ts: bigint;
};

export type MarketTierSetEventArgs = {
  market: Address | HasAddress;
  riskTier: number;
  ts: number | bigint;
};

export function getMarketTierSetEventEncoder(): FixedSizeEncoder<MarketTierSetEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["riskTier", getU8Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(MARKET_TIER_SET_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketTierSetEventDecoder(): FixedSizeDecoder<MarketTierSetEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["riskTier", getU8Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(MARKET_TIER_SET_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketTierSetEventCodec(): FixedSizeCodec<
  MarketTierSetEventArgs,
  MarketTierSetEvent
> {
  return combineCodec(
    getMarketTierSetEventEncoder(),
    getMarketTierSetEventDecoder(),
  );
}

export function parseMarketTierSetEvent(
  data: ReadonlyUint8Array | Uint8Array,
): MarketTierSetEvent {
  if (containsBytes(data, MARKET_TIER_SET_EVENT_DISCRIMINATOR, 0)) {
    return getMarketTierSetEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "MarketTierSetEvent" event discriminators.',
  );
}
