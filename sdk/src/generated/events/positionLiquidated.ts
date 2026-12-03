import {
  combineCodec,
  containsBytes,
  fixEncoderSize,
  getAddressDecoder,
  getAddressEncoder,
  getBooleanDecoder,
  getBooleanEncoder,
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

export const POSITION_LIQUIDATED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([40, 107, 90, 214, 96, 30, 61, 128]);

export function getPositionLiquidatedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    POSITION_LIQUIDATED_EVENT_DISCRIMINATOR,
  );
}

export type PositionLiquidatedEvent = {
  position: Address;
  owner: Address;
  market: Address;
  outcome: number;
  shares: bigint;
  entryPrice: bigint;
  markPrice: bigint;
  margin: bigint;
  equity: bigint;
  bankruptcyPrice: bigint;
  full: boolean;
  sharesClosed: bigint;
  sharesAfter: bigint;
  marginAfter: bigint;
  closePrice: bigint;
  penalty: bigint;
  returned: bigint;
  shortfall: bigint;
  profitFee: bigint;
  holdingFee: bigint;
  priceTs: bigint;
  ts: bigint;
  poolLpAssets: bigint;
  poolReserved: bigint;
};

export type PositionLiquidatedEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  outcome: number;
  shares: number | bigint;
  entryPrice: number | bigint;
  markPrice: number | bigint;
  margin: number | bigint;
  equity: number | bigint;
  bankruptcyPrice: number | bigint;
  full: boolean;
  sharesClosed: number | bigint;
  sharesAfter: number | bigint;
  marginAfter: number | bigint;
  closePrice: number | bigint;
  penalty: number | bigint;
  returned: number | bigint;
  shortfall: number | bigint;
  profitFee: number | bigint;
  holdingFee: number | bigint;
  priceTs: number | bigint;
  ts: number | bigint;
  poolLpAssets: number | bigint;
  poolReserved: number | bigint;
};

export function getPositionLiquidatedEventEncoder(): FixedSizeEncoder<PositionLiquidatedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["outcome", getU8Encoder()],
      ["shares", getU64Encoder()],
      ["entryPrice", getU64Encoder()],
      ["markPrice", getU64Encoder()],
      ["margin", getU64Encoder()],
      ["equity", getI64Encoder()],
      ["bankruptcyPrice", getU64Encoder()],
      ["full", getBooleanEncoder()],
      ["sharesClosed", getU64Encoder()],
      ["sharesAfter", getU64Encoder()],
      ["marginAfter", getU64Encoder()],
      ["closePrice", getU64Encoder()],
      ["penalty", getU64Encoder()],
      ["returned", getU64Encoder()],
      ["shortfall", getU64Encoder()],
      ["profitFee", getU64Encoder()],
      ["holdingFee", getU64Encoder()],
      ["priceTs", getI64Encoder()],
      ["ts", getI64Encoder()],
      ["poolLpAssets", getU64Encoder()],
      ["poolReserved", getU64Encoder()],
    ]),
    [getConstantEncoder(POSITION_LIQUIDATED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionLiquidatedEventDecoder(): FixedSizeDecoder<PositionLiquidatedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["outcome", getU8Decoder()],
      ["shares", getU64Decoder()],
      ["entryPrice", getU64Decoder()],
      ["markPrice", getU64Decoder()],
      ["margin", getU64Decoder()],
      ["equity", getI64Decoder()],
      ["bankruptcyPrice", getU64Decoder()],
      ["full", getBooleanDecoder()],
      ["sharesClosed", getU64Decoder()],
      ["sharesAfter", getU64Decoder()],
      ["marginAfter", getU64Decoder()],
      ["closePrice", getU64Decoder()],
      ["penalty", getU64Decoder()],
      ["returned", getU64Decoder()],
      ["shortfall", getU64Decoder()],
      ["profitFee", getU64Decoder()],
      ["holdingFee", getU64Decoder()],
      ["priceTs", getI64Decoder()],
      ["ts", getI64Decoder()],
      ["poolLpAssets", getU64Decoder()],
      ["poolReserved", getU64Decoder()],
    ]),
    [getConstantDecoder(POSITION_LIQUIDATED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionLiquidatedEventCodec(): FixedSizeCodec<
  PositionLiquidatedEventArgs,
  PositionLiquidatedEvent
> {
  return combineCodec(
    getPositionLiquidatedEventEncoder(),
    getPositionLiquidatedEventDecoder(),
  );
}

export function parsePositionLiquidatedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): PositionLiquidatedEvent {
  if (containsBytes(data, POSITION_LIQUIDATED_EVENT_DISCRIMINATOR, 0)) {
    return getPositionLiquidatedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "PositionLiquidatedEvent" event discriminators.',
  );
}
