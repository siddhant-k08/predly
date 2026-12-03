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

export const MARKET_CLOSED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([86, 91, 119, 43, 94, 0, 217, 113]);

export function getMarketClosedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    MARKET_CLOSED_EVENT_DISCRIMINATOR,
  );
}

export type MarketClosedEvent = { market: Address; ts: bigint };

export type MarketClosedEventArgs = {
  market: Address | HasAddress;
  ts: number | bigint;
};

export function getMarketClosedEventEncoder(): FixedSizeEncoder<MarketClosedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(MARKET_CLOSED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketClosedEventDecoder(): FixedSizeDecoder<MarketClosedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(MARKET_CLOSED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketClosedEventCodec(): FixedSizeCodec<
  MarketClosedEventArgs,
  MarketClosedEvent
> {
  return combineCodec(
    getMarketClosedEventEncoder(),
    getMarketClosedEventDecoder(),
  );
}

export function parseMarketClosedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): MarketClosedEvent {
  if (containsBytes(data, MARKET_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return getMarketClosedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "MarketClosedEvent" event discriminators.',
  );
}
