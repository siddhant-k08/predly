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

export const KEEPER_REWARDED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([90, 33, 161, 53, 189, 69, 8, 10]);

export function getKeeperRewardedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    KEEPER_REWARDED_EVENT_DISCRIMINATOR,
  );
}

export type KeeperRewardedEvent = {
  keeper: Address;
  position: Address;
  market: Address;
  amount: bigint;
  ts: bigint;
};

export type KeeperRewardedEventArgs = {
  keeper: Address | HasAddress;
  position: Address | HasAddress;
  market: Address | HasAddress;
  amount: number | bigint;
  ts: number | bigint;
};

export function getKeeperRewardedEventEncoder(): FixedSizeEncoder<KeeperRewardedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["keeper", getAddressEncoder()],
      ["position", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["amount", getU64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(KEEPER_REWARDED_EVENT_DISCRIMINATOR)],
  );
}

export function getKeeperRewardedEventDecoder(): FixedSizeDecoder<KeeperRewardedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["keeper", getAddressDecoder()],
      ["position", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["amount", getU64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(KEEPER_REWARDED_EVENT_DISCRIMINATOR)],
  );
}

export function getKeeperRewardedEventCodec(): FixedSizeCodec<
  KeeperRewardedEventArgs,
  KeeperRewardedEvent
> {
  return combineCodec(
    getKeeperRewardedEventEncoder(),
    getKeeperRewardedEventDecoder(),
  );
}

export function parseKeeperRewardedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): KeeperRewardedEvent {
  if (containsBytes(data, KEEPER_REWARDED_EVENT_DISCRIMINATOR, 0)) {
    return getKeeperRewardedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "KeeperRewardedEvent" event discriminators.',
  );
}
