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

export const CONFIG_UPDATED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([40, 241, 230, 122, 11, 19, 198, 194]);

export function getConfigUpdatedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    CONFIG_UPDATED_EVENT_DISCRIMINATOR,
  );
}

export type ConfigUpdatedEvent = {
  operator: Address;
  treasury: Address;
  ts: bigint;
};

export type ConfigUpdatedEventArgs = {
  operator: Address | HasAddress;
  treasury: Address | HasAddress;
  ts: number | bigint;
};

export function getConfigUpdatedEventEncoder(): FixedSizeEncoder<ConfigUpdatedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["operator", getAddressEncoder()],
      ["treasury", getAddressEncoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(CONFIG_UPDATED_EVENT_DISCRIMINATOR)],
  );
}

export function getConfigUpdatedEventDecoder(): FixedSizeDecoder<ConfigUpdatedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["operator", getAddressDecoder()],
      ["treasury", getAddressDecoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(CONFIG_UPDATED_EVENT_DISCRIMINATOR)],
  );
}

export function getConfigUpdatedEventCodec(): FixedSizeCodec<
  ConfigUpdatedEventArgs,
  ConfigUpdatedEvent
> {
  return combineCodec(
    getConfigUpdatedEventEncoder(),
    getConfigUpdatedEventDecoder(),
  );
}

export function parseConfigUpdatedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): ConfigUpdatedEvent {
  if (containsBytes(data, CONFIG_UPDATED_EVENT_DISCRIMINATOR, 0)) {
    return getConfigUpdatedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "ConfigUpdatedEvent" event discriminators.',
  );
}
