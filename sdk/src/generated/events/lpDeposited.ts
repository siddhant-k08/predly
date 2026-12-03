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
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const LP_DEPOSITED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([85, 211, 184, 159, 176, 224, 28, 72]);

export function getLpDepositedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    LP_DEPOSITED_EVENT_DISCRIMINATOR,
  );
}

export type LpDepositedEvent = {
  owner: Address;
  amount: bigint;
  shares: bigint;
  lpAssets: bigint;
  lpSupply: bigint;
  ts: bigint;
};

export type LpDepositedEventArgs = {
  owner: Address | HasAddress;
  amount: number | bigint;
  shares: number | bigint;
  lpAssets: number | bigint;
  lpSupply: number | bigint;
  ts: number | bigint;
};

export function getLpDepositedEventEncoder(): FixedSizeEncoder<LpDepositedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["owner", getAddressEncoder()],
      ["amount", getU64Encoder()],
      ["shares", getU64Encoder()],
      ["lpAssets", getU64Encoder()],
      ["lpSupply", getU64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(LP_DEPOSITED_EVENT_DISCRIMINATOR)],
  );
}

export function getLpDepositedEventDecoder(): FixedSizeDecoder<LpDepositedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["owner", getAddressDecoder()],
      ["amount", getU64Decoder()],
      ["shares", getU64Decoder()],
      ["lpAssets", getU64Decoder()],
      ["lpSupply", getU64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(LP_DEPOSITED_EVENT_DISCRIMINATOR)],
  );
}

export function getLpDepositedEventCodec(): FixedSizeCodec<
  LpDepositedEventArgs,
  LpDepositedEvent
> {
  return combineCodec(
    getLpDepositedEventEncoder(),
    getLpDepositedEventDecoder(),
  );
}

export function parseLpDepositedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): LpDepositedEvent {
  if (containsBytes(data, LP_DEPOSITED_EVENT_DISCRIMINATOR, 0)) {
    return getLpDepositedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "LpDepositedEvent" event discriminators.',
  );
}
