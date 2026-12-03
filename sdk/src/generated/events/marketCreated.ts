import {
  addDecoderSizePrefix,
  addEncoderSizePrefix,
  combineCodec,
  containsBytes,
  fixDecoderSize,
  fixEncoderSize,
  getAddressDecoder,
  getAddressEncoder,
  getBytesDecoder,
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
  getUtf8Decoder,
  getUtf8Encoder,
  type Address,
  type Codec,
  type Decoder,
  type Encoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const MARKET_CREATED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([88, 184, 130, 231, 226, 84, 6, 58]);

export function getMarketCreatedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    MARKET_CREATED_EVENT_DISCRIMINATOR,
  );
}

export type MarketCreatedEvent = {
  market: Address;
  marketId: ReadonlyUint8Array;
  source: number;
  sourceId: string;
  closeTs: bigint;
  reduceOnlyTs: bigint;
  ts: bigint;
};

export type MarketCreatedEventArgs = {
  market: Address | HasAddress;
  marketId: ReadonlyUint8Array;
  source: number;
  sourceId: string;
  closeTs: number | bigint;
  reduceOnlyTs: number | bigint;
  ts: number | bigint;
};

export function getMarketCreatedEventEncoder(): Encoder<MarketCreatedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["marketId", fixEncoderSize(getBytesEncoder(), 32)],
      ["source", getU8Encoder()],
      ["sourceId", addEncoderSizePrefix(getUtf8Encoder(), getU32Encoder())],
      ["closeTs", getI64Encoder()],
      ["reduceOnlyTs", getI64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(MARKET_CREATED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketCreatedEventDecoder(): Decoder<MarketCreatedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["marketId", fixDecoderSize(getBytesDecoder(), 32)],
      ["source", getU8Decoder()],
      ["sourceId", addDecoderSizePrefix(getUtf8Decoder(), getU32Decoder())],
      ["closeTs", getI64Decoder()],
      ["reduceOnlyTs", getI64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(MARKET_CREATED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarketCreatedEventCodec(): Codec<
  MarketCreatedEventArgs,
  MarketCreatedEvent
> {
  return combineCodec(
    getMarketCreatedEventEncoder(),
    getMarketCreatedEventDecoder(),
  );
}

export function parseMarketCreatedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): MarketCreatedEvent {
  if (containsBytes(data, MARKET_CREATED_EVENT_DISCRIMINATOR, 0)) {
    return getMarketCreatedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "MarketCreatedEvent" event discriminators.',
  );
}
