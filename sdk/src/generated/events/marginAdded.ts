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

export const MARGIN_ADDED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([121, 187, 28, 95, 195, 171, 37, 8]);

export function getMarginAddedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    MARGIN_ADDED_EVENT_DISCRIMINATOR,
  );
}

export type MarginAddedEvent = {
  position: Address;
  owner: Address;
  market: Address;
  amount: bigint;
  holdingFee: bigint;
  newMargin: bigint;
  ts: bigint;
};

export type MarginAddedEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  amount: number | bigint;
  holdingFee: number | bigint;
  newMargin: number | bigint;
  ts: number | bigint;
};

export function getMarginAddedEventEncoder(): FixedSizeEncoder<MarginAddedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["amount", getU64Encoder()],
      ["holdingFee", getU64Encoder()],
      ["newMargin", getU64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(MARGIN_ADDED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarginAddedEventDecoder(): FixedSizeDecoder<MarginAddedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["amount", getU64Decoder()],
      ["holdingFee", getU64Decoder()],
      ["newMargin", getU64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(MARGIN_ADDED_EVENT_DISCRIMINATOR)],
  );
}

export function getMarginAddedEventCodec(): FixedSizeCodec<
  MarginAddedEventArgs,
  MarginAddedEvent
> {
  return combineCodec(
    getMarginAddedEventEncoder(),
    getMarginAddedEventDecoder(),
  );
}

export function parseMarginAddedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): MarginAddedEvent {
  if (containsBytes(data, MARGIN_ADDED_EVENT_DISCRIMINATOR, 0)) {
    return getMarginAddedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "MarginAddedEvent" event discriminators.',
  );
}
