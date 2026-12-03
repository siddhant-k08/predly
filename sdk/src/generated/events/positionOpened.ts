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

export const POSITION_OPENED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([237, 175, 243, 230, 147, 117, 101, 121]);

export function getPositionOpenedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    POSITION_OPENED_EVENT_DISCRIMINATOR,
  );
}

export type PositionOpenedEvent = {
  position: Address;
  owner: Address;
  market: Address;
  nonce: bigint;
  outcome: number;
  shares: bigint;
  entryPrice: bigint;
  notional: bigint;
  marginIn: bigint;
  margin: bigint;
  openFee: bigint;
  maxPayout: bigint;
  leverageBps: number;
  priceTs: bigint;
  ts: bigint;
  poolLpAssets: bigint;
  poolReserved: bigint;
};

export type PositionOpenedEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  nonce: number | bigint;
  outcome: number;
  shares: number | bigint;
  entryPrice: number | bigint;
  notional: number | bigint;
  marginIn: number | bigint;
  margin: number | bigint;
  openFee: number | bigint;
  maxPayout: number | bigint;
  leverageBps: number;
  priceTs: number | bigint;
  ts: number | bigint;
  poolLpAssets: number | bigint;
  poolReserved: number | bigint;
};

export function getPositionOpenedEventEncoder(): FixedSizeEncoder<PositionOpenedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["nonce", getU64Encoder()],
      ["outcome", getU8Encoder()],
      ["shares", getU64Encoder()],
      ["entryPrice", getU64Encoder()],
      ["notional", getU64Encoder()],
      ["marginIn", getU64Encoder()],
      ["margin", getU64Encoder()],
      ["openFee", getU64Encoder()],
      ["maxPayout", getU64Encoder()],
      ["leverageBps", getU32Encoder()],
      ["priceTs", getI64Encoder()],
      ["ts", getI64Encoder()],
      ["poolLpAssets", getU64Encoder()],
      ["poolReserved", getU64Encoder()],
    ]),
    [getConstantEncoder(POSITION_OPENED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionOpenedEventDecoder(): FixedSizeDecoder<PositionOpenedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["nonce", getU64Decoder()],
      ["outcome", getU8Decoder()],
      ["shares", getU64Decoder()],
      ["entryPrice", getU64Decoder()],
      ["notional", getU64Decoder()],
      ["marginIn", getU64Decoder()],
      ["margin", getU64Decoder()],
      ["openFee", getU64Decoder()],
      ["maxPayout", getU64Decoder()],
      ["leverageBps", getU32Decoder()],
      ["priceTs", getI64Decoder()],
      ["ts", getI64Decoder()],
      ["poolLpAssets", getU64Decoder()],
      ["poolReserved", getU64Decoder()],
    ]),
    [getConstantDecoder(POSITION_OPENED_EVENT_DISCRIMINATOR)],
  );
}

export function getPositionOpenedEventCodec(): FixedSizeCodec<
  PositionOpenedEventArgs,
  PositionOpenedEvent
> {
  return combineCodec(
    getPositionOpenedEventEncoder(),
    getPositionOpenedEventDecoder(),
  );
}

export function parsePositionOpenedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): PositionOpenedEvent {
  if (containsBytes(data, POSITION_OPENED_EVENT_DISCRIMINATOR, 0)) {
    return getPositionOpenedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "PositionOpenedEvent" event discriminators.',
  );
}
