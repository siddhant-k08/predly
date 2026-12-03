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

export const FAUCET_MINTED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([228, 230, 157, 243, 15, 10, 221, 100]);

export function getFaucetMintedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    FAUCET_MINTED_EVENT_DISCRIMINATOR,
  );
}

export type FaucetMintedEvent = {
  user: Address;
  amount: bigint;
  mintedToday: bigint;
  ts: bigint;
};

export type FaucetMintedEventArgs = {
  user: Address | HasAddress;
  amount: number | bigint;
  mintedToday: number | bigint;
  ts: number | bigint;
};

export function getFaucetMintedEventEncoder(): FixedSizeEncoder<FaucetMintedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["user", getAddressEncoder()],
      ["amount", getU64Encoder()],
      ["mintedToday", getU64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(FAUCET_MINTED_EVENT_DISCRIMINATOR)],
  );
}

export function getFaucetMintedEventDecoder(): FixedSizeDecoder<FaucetMintedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["user", getAddressDecoder()],
      ["amount", getU64Decoder()],
      ["mintedToday", getU64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(FAUCET_MINTED_EVENT_DISCRIMINATOR)],
  );
}

export function getFaucetMintedEventCodec(): FixedSizeCodec<
  FaucetMintedEventArgs,
  FaucetMintedEvent
> {
  return combineCodec(
    getFaucetMintedEventEncoder(),
    getFaucetMintedEventDecoder(),
  );
}

export function parseFaucetMintedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): FaucetMintedEvent {
  if (containsBytes(data, FAUCET_MINTED_EVENT_DISCRIMINATOR, 0)) {
    return getFaucetMintedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "FaucetMintedEvent" event discriminators.',
  );
}
