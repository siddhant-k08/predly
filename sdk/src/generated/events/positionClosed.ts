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

export const POSITION_CLOSED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([157, 163, 227, 228, 13, 97, 138, 121]);

export function getPositionClosedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    POSITION_CLOSED_EVENT_DISCRIMINATOR,
  );
}

export type PositionClosedEvent = {
  position: Address;
  owner: Address;
  market: Address;
  outcome: number;
  shares: bigint;
  entryPrice: bigint;
  exitPrice: bigint;
  margin: bigint;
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

export type PositionClosedEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  outcome: number;
  shares: number | bigint;
  entryPrice: number | bigint;
  exitPrice: number | bigint;
  margin: number | bigint;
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

export function getPositionClosedEventEncoder(): FixedSizeEncoder<PositionClosedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["outcome", getU8Encoder()],
      ["shares", getU64Encoder()],
      ["entryPrice", getU64Encoder()],
      ["exitPrice", getU64Encoder()],
      ["margin", getU64Encoder()],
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
    [getConstantEncoder(POSITION_CLOSED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionClosedEventDecoder(): FixedSizeDecoder<PositionClosedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["outcome", getU8Decoder()],
      ["shares", getU64Decoder()],
      ["entryPrice", getU64Decoder()],
      ["exitPrice", getU64Decoder()],
      ["margin", getU64Decoder()],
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
    [getConstantDecoder(POSITION_CLOSED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionClosedEventCodec(): FixedSizeCodec<
  PositionClosedEventArgs,
  PositionClosedEvent
> {
  return combineCodec(
    getPositionClosedEventEncoder(),
    getPositionClosedEventDecoder(),
  );
}

export function parsePositionClosedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): PositionClosedEvent {
  if (containsBytes(data, POSITION_CLOSED_EVENT_DISCRIMINATOR, 0)) {
    return getPositionClosedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "PositionClosedEvent" event discriminators.',
  );
}
