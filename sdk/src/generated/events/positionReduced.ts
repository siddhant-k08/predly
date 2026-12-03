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
  getU64Decoder,
  getU64Encoder,
  getU8Decoder,
  getU8Encoder,
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const POSITION_REDUCED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([251, 198, 158, 1, 128, 208, 153, 2]);

export function getPositionReducedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    POSITION_REDUCED_EVENT_DISCRIMINATOR,
  );
}

export type PositionReducedEvent = {
  position: Address;
  owner: Address;
  market: Address;
  outcome: number;
  entryPrice: bigint;
  exitPrice: bigint;
  sharesClosed: bigint;
  sharesLeft: bigint;
  marginClosed: bigint;
  marginLeft: bigint;
  pnl: bigint;
  profitFee: bigint;
  holdingFee: bigint;
  toTrader: bigint;
  toProtocol: bigint;
  priceTs: bigint;
  ts: bigint;
  poolLpAssets: bigint;
  poolReserved: bigint;
};

export type PositionReducedEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  outcome: number;
  entryPrice: number | bigint;
  exitPrice: number | bigint;
  sharesClosed: number | bigint;
  sharesLeft: number | bigint;
  marginClosed: number | bigint;
  marginLeft: number | bigint;
  pnl: number | bigint;
  profitFee: number | bigint;
  holdingFee: number | bigint;
  toTrader: number | bigint;
  toProtocol: number | bigint;
  priceTs: number | bigint;
  ts: number | bigint;
  poolLpAssets: number | bigint;
  poolReserved: number | bigint;
};

export function getPositionReducedEventEncoder(): FixedSizeEncoder<PositionReducedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["outcome", getU8Encoder()],
      ["entryPrice", getU64Encoder()],
      ["exitPrice", getU64Encoder()],
      ["sharesClosed", getU64Encoder()],
      ["sharesLeft", getU64Encoder()],
      ["marginClosed", getU64Encoder()],
      ["marginLeft", getU64Encoder()],
      ["pnl", getI64Encoder()],
      ["profitFee", getU64Encoder()],
      ["holdingFee", getU64Encoder()],
      ["toTrader", getU64Encoder()],
      ["toProtocol", getU64Encoder()],
      ["priceTs", getI64Encoder()],
      ["ts", getI64Encoder()],
      ["poolLpAssets", getU64Encoder()],
      ["poolReserved", getU64Encoder()],
    ]),
    [getConstantEncoder(POSITION_REDUCED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionReducedEventDecoder(): FixedSizeDecoder<PositionReducedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["outcome", getU8Decoder()],
      ["entryPrice", getU64Decoder()],
      ["exitPrice", getU64Decoder()],
      ["sharesClosed", getU64Decoder()],
      ["sharesLeft", getU64Decoder()],
      ["marginClosed", getU64Decoder()],
      ["marginLeft", getU64Decoder()],
      ["pnl", getI64Decoder()],
      ["profitFee", getU64Decoder()],
      ["holdingFee", getU64Decoder()],
      ["toTrader", getU64Decoder()],
      ["toProtocol", getU64Decoder()],
      ["priceTs", getI64Decoder()],
      ["ts", getI64Decoder()],
      ["poolLpAssets", getU64Decoder()],
      ["poolReserved", getU64Decoder()],
    ]),
    [getConstantDecoder(POSITION_REDUCED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionReducedEventCodec(): FixedSizeCodec<
  PositionReducedEventArgs,
  PositionReducedEvent
> {
  return combineCodec(
    getPositionReducedEventEncoder(),
    getPositionReducedEventDecoder(),
  );
}

export function parsePositionReducedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): PositionReducedEvent {
  if (containsBytes(data, POSITION_REDUCED_EVENT_DISCRIMINATOR, 0)) {
    return getPositionReducedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "PositionReducedEvent" event discriminators.',
  );
}
