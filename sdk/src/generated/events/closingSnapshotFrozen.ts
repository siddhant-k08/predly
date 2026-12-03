import {
  combineCodec,
  containsBytes,
  fixEncoderSize,
  getAddressDecoder,
  getAddressEncoder,
  getArrayDecoder,
  getArrayEncoder,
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
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const CLOSING_SNAPSHOT_FROZEN_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([39, 1, 116, 227, 223, 187, 91, 95]);

export function getClosingSnapshotFrozenEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    CLOSING_SNAPSHOT_FROZEN_EVENT_DISCRIMINATOR,
  );
}

export type ClosingSnapshotFrozenEvent = {
  market: Address;
  mark: Array<bigint>;
  priceTs: bigint;
  windowEnds: bigint;
  atRiskPositions: number;
  ts: bigint;
};

export type ClosingSnapshotFrozenEventArgs = {
  market: Address | HasAddress;
  mark: Array<number | bigint>;
  priceTs: number | bigint;
  windowEnds: number | bigint;
  atRiskPositions: number;
  ts: number | bigint;
};

export function getClosingSnapshotFrozenEventEncoder(): FixedSizeEncoder<ClosingSnapshotFrozenEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["mark", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["priceTs", getI64Encoder()],
      ["windowEnds", getI64Encoder()],
      ["atRiskPositions", getU32Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(CLOSING_SNAPSHOT_FROZEN_EVENT_DISCRIMINATOR)],
  );
}

export function getClosingSnapshotFrozenEventDecoder(): FixedSizeDecoder<ClosingSnapshotFrozenEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["mark", getArrayDecoder(getU64Decoder(), { size: 2 })],
      ["priceTs", getI64Decoder()],
      ["windowEnds", getI64Decoder()],
      ["atRiskPositions", getU32Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(CLOSING_SNAPSHOT_FROZEN_EVENT_DISCRIMINATOR)],
  );
}

export function getClosingSnapshotFrozenEventCodec(): FixedSizeCodec<
  ClosingSnapshotFrozenEventArgs,
  ClosingSnapshotFrozenEvent
> {
  return combineCodec(
    getClosingSnapshotFrozenEventEncoder(),
    getClosingSnapshotFrozenEventDecoder(),
  );
}

export function parseClosingSnapshotFrozenEvent(
  data: ReadonlyUint8Array | Uint8Array,
): ClosingSnapshotFrozenEvent {
  if (containsBytes(data, CLOSING_SNAPSHOT_FROZEN_EVENT_DISCRIMINATOR, 0)) {
    return getClosingSnapshotFrozenEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "ClosingSnapshotFrozenEvent" event discriminators.',
  );
}
