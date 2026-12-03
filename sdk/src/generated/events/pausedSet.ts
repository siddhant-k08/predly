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
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const PAUSED_SET_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([171, 125, 127, 156, 233, 81, 68, 66]);

export function getPausedSetEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    PAUSED_SET_EVENT_DISCRIMINATOR,
  );
}

export type PausedSetEvent = { paused: boolean; by: Address; ts: bigint };

export type PausedSetEventArgs = {
  paused: boolean;
  by: Address | HasAddress;
  ts: number | bigint;
};

export function getPausedSetEventEncoder(): FixedSizeEncoder<PausedSetEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["paused", getBooleanEncoder()],
      ["by", getAddressEncoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(PAUSED_SET_EVENT_DISCRIMINATOR)],
  );
}

export function getPausedSetEventDecoder(): FixedSizeDecoder<PausedSetEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["paused", getBooleanDecoder()],
      ["by", getAddressDecoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(PAUSED_SET_EVENT_DISCRIMINATOR)],
  );
}

export function getPausedSetEventCodec(): FixedSizeCodec<
  PausedSetEventArgs,
  PausedSetEvent
> {
  return combineCodec(getPausedSetEventEncoder(), getPausedSetEventDecoder());
}

export function parsePausedSetEvent(
  data: ReadonlyUint8Array | Uint8Array,
): PausedSetEvent {
  if (containsBytes(data, PAUSED_SET_EVENT_DISCRIMINATOR, 0)) {
    return getPausedSetEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "PausedSetEvent" event discriminators.',
  );
}
