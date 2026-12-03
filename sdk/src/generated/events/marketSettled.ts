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
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const MARKET_SETTLED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([237, 212, 22, 175, 201, 117, 215, 99]);

export function getMarketSettledEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    MARKET_SETTLED_EVENT_DISCRIMINATOR,
  );
}

export type MarketSettledEvent = { market: Address; ts: bigint };

export type MarketSettledEventArgs = {
  market: Address | HasAddress;
  ts: number | bigint;
};

export function getMarketSettledEventEncoder(): FixedSizeEncoder<MarketSettledEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(MARKET_SETTLED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketSettledEventDecoder(): FixedSizeDecoder<MarketSettledEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(MARKET_SETTLED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketSettledEventCodec(): FixedSizeCodec<
  MarketSettledEventArgs,
  MarketSettledEvent
> {
  return combineCodec(
    getMarketSettledEventEncoder(),
    getMarketSettledEventDecoder(),
  );
}

export function parseMarketSettledEvent(
  data: ReadonlyUint8Array | Uint8Array,
): MarketSettledEvent {
  if (containsBytes(data, MARKET_SETTLED_EVENT_DISCRIMINATOR, 0)) {
    return getMarketSettledEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "MarketSettledEvent" event discriminators.',
  );
}
