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

export const LP_WITHDRAWN_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([188, 10, 43, 60, 223, 238, 51, 153]);

export function getLpWithdrawnEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    LP_WITHDRAWN_EVENT_DISCRIMINATOR,
  );
}

export type LpWithdrawnEvent = {
  owner: Address;
  amount: bigint;
  shares: bigint;
  lpAssets: bigint;
  lpSupply: bigint;
  ts: bigint;
};

export type LpWithdrawnEventArgs = {
  owner: Address | HasAddress;
  amount: number | bigint;
  shares: number | bigint;
  lpAssets: number | bigint;
  lpSupply: number | bigint;
  ts: number | bigint;
};

export function getLpWithdrawnEventEncoder(): FixedSizeEncoder<LpWithdrawnEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["owner", getAddressEncoder()],
      ["amount", getU64Encoder()],
      ["shares", getU64Encoder()],
      ["lpAssets", getU64Encoder()],
      ["lpSupply", getU64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(LP_WITHDRAWN_EVENT_DISCRIMINATOR)],
  );
}

export function getLpWithdrawnEventDecoder(): FixedSizeDecoder<LpWithdrawnEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["owner", getAddressDecoder()],
      ["amount", getU64Decoder()],
      ["shares", getU64Decoder()],
      ["lpAssets", getU64Decoder()],
      ["lpSupply", getU64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(LP_WITHDRAWN_EVENT_DISCRIMINATOR)],
  );
}

export function getLpWithdrawnEventCodec(): FixedSizeCodec<
  LpWithdrawnEventArgs,
  LpWithdrawnEvent
> {
  return combineCodec(
    getLpWithdrawnEventEncoder(),
    getLpWithdrawnEventDecoder(),
  );
}

export function parseLpWithdrawnEvent(
  data: ReadonlyUint8Array | Uint8Array,
): LpWithdrawnEvent {
  if (containsBytes(data, LP_WITHDRAWN_EVENT_DISCRIMINATOR, 0)) {
    return getLpWithdrawnEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "LpWithdrawnEvent" event discriminators.',
  );
}
