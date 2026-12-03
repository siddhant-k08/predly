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
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const REDUCE_ONLY_MOVED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([211, 130, 214, 12, 92, 130, 127, 133]);

export function getReduceOnlyMovedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    REDUCE_ONLY_MOVED_EVENT_DISCRIMINATOR,
  );
}

export type ReduceOnlyMovedEvent = {
  market: Address;
  from: bigint;
  to: bigint;
  ts: bigint;
};

export type ReduceOnlyMovedEventArgs = {
  market: Address | HasAddress;
  from: number | bigint;
  to: number | bigint;
  ts: number | bigint;
};

export function getReduceOnlyMovedEventEncoder(): FixedSizeEncoder<ReduceOnlyMovedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["market", getAddressEncoder()],
      ["from", getI64Encoder()],
      ["to", getI64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(REDUCE_ONLY_MOVED_EVENT_DISCRIMINATOR)],
  );
}

export function getReduceOnlyMovedEventDecoder(): FixedSizeDecoder<ReduceOnlyMovedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["market", getAddressDecoder()],
      ["from", getI64Decoder()],
      ["to", getI64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(REDUCE_ONLY_MOVED_EVENT_DISCRIMINATOR)],
  );
}

export function getReduceOnlyMovedEventCodec(): FixedSizeCodec<
  ReduceOnlyMovedEventArgs,
  ReduceOnlyMovedEvent
> {
  return combineCodec(
    getReduceOnlyMovedEventEncoder(),
    getReduceOnlyMovedEventDecoder(),
  );
}

export function parseReduceOnlyMovedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): ReduceOnlyMovedEvent {
  if (containsBytes(data, REDUCE_ONLY_MOVED_EVENT_DISCRIMINATOR, 0)) {
    return getReduceOnlyMovedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "ReduceOnlyMovedEvent" event discriminators.',
  );
}
