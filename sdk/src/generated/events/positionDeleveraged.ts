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

export const POSITION_DELEVERAGED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([108, 14, 146, 114, 186, 45, 241, 84]);

export function getPositionDeleveragedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    POSITION_DELEVERAGED_EVENT_DISCRIMINATOR,
  );
}

export type PositionDeleveragedEvent = {
  position: Address;
  owner: Address;
  market: Address;
  outcome: number;
  markPrice: bigint;
  sharesBefore: bigint;
  sharesAfter: bigint;
  marginBefore: bigint;
  marginAfter: bigint;
  realizedPnl: bigint;
  profitFee: bigint;
  holdingFee: bigint;
  priceTs: bigint;
  ts: bigint;
  poolLpAssets: bigint;
  poolReserved: bigint;
};

export type PositionDeleveragedEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  outcome: number;
  markPrice: number | bigint;
  sharesBefore: number | bigint;
  sharesAfter: number | bigint;
  marginBefore: number | bigint;
  marginAfter: number | bigint;
  realizedPnl: number | bigint;
  profitFee: number | bigint;
  holdingFee: number | bigint;
  priceTs: number | bigint;
  ts: number | bigint;
  poolLpAssets: number | bigint;
  poolReserved: number | bigint;
};

export function getPositionDeleveragedEventEncoder(): FixedSizeEncoder<PositionDeleveragedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["outcome", getU8Encoder()],
      ["markPrice", getU64Encoder()],
      ["sharesBefore", getU64Encoder()],
      ["sharesAfter", getU64Encoder()],
      ["marginBefore", getU64Encoder()],
      ["marginAfter", getU64Encoder()],
      ["realizedPnl", getI64Encoder()],
      ["profitFee", getU64Encoder()],
      ["holdingFee", getU64Encoder()],
      ["priceTs", getI64Encoder()],
      ["ts", getI64Encoder()],
      ["poolLpAssets", getU64Encoder()],
      ["poolReserved", getU64Encoder()],
    ]),
    [getConstantEncoder(POSITION_DELEVERAGED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionDeleveragedEventDecoder(): FixedSizeDecoder<PositionDeleveragedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["outcome", getU8Decoder()],
      ["markPrice", getU64Decoder()],
      ["sharesBefore", getU64Decoder()],
      ["sharesAfter", getU64Decoder()],
      ["marginBefore", getU64Decoder()],
      ["marginAfter", getU64Decoder()],
      ["realizedPnl", getI64Decoder()],
      ["profitFee", getU64Decoder()],
      ["holdingFee", getU64Decoder()],
      ["priceTs", getI64Decoder()],
      ["ts", getI64Decoder()],
      ["poolLpAssets", getU64Decoder()],
      ["poolReserved", getU64Decoder()],
    ]),
    [getConstantDecoder(POSITION_DELEVERAGED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionDeleveragedEventCodec(): FixedSizeCodec<
  PositionDeleveragedEventArgs,
  PositionDeleveragedEvent
> {
  return combineCodec(
    getPositionDeleveragedEventEncoder(),
    getPositionDeleveragedEventDecoder(),
  );
}

export function parsePositionDeleveragedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): PositionDeleveragedEvent {
  if (containsBytes(data, POSITION_DELEVERAGED_EVENT_DISCRIMINATOR, 0)) {
    return getPositionDeleveragedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "PositionDeleveragedEvent" event discriminators.',
  );
}
