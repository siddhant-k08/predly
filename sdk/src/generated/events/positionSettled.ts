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

export const POSITION_SETTLED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([75, 100, 92, 189, 245, 116, 252, 221]);

export function getPositionSettledEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    POSITION_SETTLED_EVENT_DISCRIMINATOR,
  );
}

export type PositionSettledEvent = {
  position: Address;
  owner: Address;
  market: Address;
  outcome: number;
  won: boolean;
  voided: boolean;
  shares: bigint;
  entryPrice: bigint;
  margin: bigint;
  pnl: bigint;
  profitFee: bigint;
  holdingFee: bigint;
  payout: bigint;
  toProtocol: bigint;
  ts: bigint;
  poolLpAssets: bigint;
  poolReserved: bigint;
};

export type PositionSettledEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  outcome: number;
  won: boolean;
  voided: boolean;
  shares: number | bigint;
  entryPrice: number | bigint;
  margin: number | bigint;
  pnl: number | bigint;
  profitFee: number | bigint;
  holdingFee: number | bigint;
  payout: number | bigint;
  toProtocol: number | bigint;
  ts: number | bigint;
  poolLpAssets: number | bigint;
  poolReserved: number | bigint;
};

export function getPositionSettledEventEncoder(): FixedSizeEncoder<PositionSettledEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["outcome", getU8Encoder()],
      ["won", getBooleanEncoder()],
      ["voided", getBooleanEncoder()],
      ["shares", getU64Encoder()],
      ["entryPrice", getU64Encoder()],
      ["margin", getU64Encoder()],
      ["pnl", getI64Encoder()],
      ["profitFee", getU64Encoder()],
      ["holdingFee", getU64Encoder()],
      ["payout", getU64Encoder()],
      ["toProtocol", getU64Encoder()],
      ["ts", getI64Encoder()],
      ["poolLpAssets", getU64Encoder()],
      ["poolReserved", getU64Encoder()],
    ]),
    [getConstantEncoder(POSITION_SETTLED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionSettledEventDecoder(): FixedSizeDecoder<PositionSettledEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["outcome", getU8Decoder()],
      ["won", getBooleanDecoder()],
      ["voided", getBooleanDecoder()],
      ["shares", getU64Decoder()],
      ["entryPrice", getU64Decoder()],
      ["margin", getU64Decoder()],
      ["pnl", getI64Decoder()],
      ["profitFee", getU64Decoder()],
      ["holdingFee", getU64Decoder()],
      ["payout", getU64Decoder()],
      ["toProtocol", getU64Decoder()],
      ["ts", getI64Decoder()],
      ["poolLpAssets", getU64Decoder()],
      ["poolReserved", getU64Decoder()],
    ]),
    [getConstantDecoder(POSITION_SETTLED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionSettledEventCodec(): FixedSizeCodec<
  PositionSettledEventArgs,
  PositionSettledEvent
> {
  return combineCodec(
    getPositionSettledEventEncoder(),
    getPositionSettledEventDecoder(),
  );
}

export function parsePositionSettledEvent(
  data: ReadonlyUint8Array | Uint8Array,
): PositionSettledEvent {
  if (containsBytes(data, POSITION_SETTLED_EVENT_DISCRIMINATOR, 0)) {
    return getPositionSettledEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "PositionSettledEvent" event discriminators.',
  );
}
