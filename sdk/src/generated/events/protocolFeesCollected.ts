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

export const PROTOCOL_FEES_COLLECTED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([165, 34, 125, 155, 15, 86, 99, 191]);

export function getProtocolFeesCollectedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    PROTOCOL_FEES_COLLECTED_EVENT_DISCRIMINATOR,
  );
}

export type ProtocolFeesCollectedEvent = {
  treasury: Address;
  amount: bigint;
  ts: bigint;
};

export type ProtocolFeesCollectedEventArgs = {
  treasury: Address | HasAddress;
  amount: number | bigint;
  ts: number | bigint;
};

export function getProtocolFeesCollectedEventEncoder(): FixedSizeEncoder<ProtocolFeesCollectedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["treasury", getAddressEncoder()],
      ["amount", getU64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(PROTOCOL_FEES_COLLECTED_EVENT_DISCRIMINATOR)],
  );
}

export function getProtocolFeesCollectedEventDecoder(): FixedSizeDecoder<ProtocolFeesCollectedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["treasury", getAddressDecoder()],
      ["amount", getU64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(PROTOCOL_FEES_COLLECTED_EVENT_DISCRIMINATOR)],
  );
}

export function getProtocolFeesCollectedEventCodec(): FixedSizeCodec<
  ProtocolFeesCollectedEventArgs,
  ProtocolFeesCollectedEvent
> {
  return combineCodec(
    getProtocolFeesCollectedEventEncoder(),
    getProtocolFeesCollectedEventDecoder(),
  );
}

export function parseProtocolFeesCollectedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): ProtocolFeesCollectedEvent {
  if (containsBytes(data, PROTOCOL_FEES_COLLECTED_EVENT_DISCRIMINATOR, 0)) {
    return getProtocolFeesCollectedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "ProtocolFeesCollectedEvent" event discriminators.',
  );
}
