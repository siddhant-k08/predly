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
  getU64Decoder,
  getU64Encoder,
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  getSourcePhaseDecoder,
  getSourcePhaseEncoder,
  type SourcePhase,
  type SourcePhaseArgs,
} from "../types";

export const SNAPSHOT_PUSHED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([21, 197, 90, 39, 248, 244, 147, 247]);

export function getSnapshotPushedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    SNAPSHOT_PUSHED_EVENT_DISCRIMINATOR,
  );
}

export type SnapshotPushedEvent = {
  market: Address;
  mark: Array<bigint>;
  index: Array<bigint>;
  priceTs: bigint;
  phase: SourcePhase;
  ts: bigint;
};

export type SnapshotPushedEventArgs = {
  market: Address | HasAddress;
  mark: Array<number | bigint>;
  index: Array<number | bigint>;
  priceTs: number | bigint;
  phase: SourcePhaseArgs;
  ts: number | bigint;
};

export function getSnapshotPushedEventEncoder(): FixedSizeEncoder<SnapshotPushedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["mark", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["index", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["priceTs", getI64Encoder()],
      ["phase", getSourcePhaseEncoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(SNAPSHOT_PUSHED_EVENT_DISCRIMINATOR)],
  );
}

export function getSnapshotPushedEventDecoder(): FixedSizeDecoder<SnapshotPushedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["mark", getArrayDecoder(getU64Decoder(), { size: 2 })],
      ["index", getArrayDecoder(getU64Decoder(), { size: 2 })],
      ["priceTs", getI64Decoder()],
      ["phase", getSourcePhaseDecoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(SNAPSHOT_PUSHED_EVENT_DISCRIMINATOR)],
  );
}

export function getSnapshotPushedEventCodec(): FixedSizeCodec<
  SnapshotPushedEventArgs,
  SnapshotPushedEvent
> {
  return combineCodec(
    getSnapshotPushedEventEncoder(),
    getSnapshotPushedEventDecoder(),
  );
}

export function parseSnapshotPushedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): SnapshotPushedEvent {
  if (containsBytes(data, SNAPSHOT_PUSHED_EVENT_DISCRIMINATOR, 0)) {
    return getSnapshotPushedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "SnapshotPushedEvent" event discriminators.',
  );
}
