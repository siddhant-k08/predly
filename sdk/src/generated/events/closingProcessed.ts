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
  getU32Decoder,
  getU32Encoder,
  getU64Decoder,
  getU64Encoder,
  getU8Decoder,
  getU8Encoder,
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export const CLOSING_PROCESSED_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([157, 2, 47, 250, 245, 41, 62, 168]);

export function getClosingProcessedEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    CLOSING_PROCESSED_EVENT_DISCRIMINATOR,
  );
}

export type ClosingProcessedEvent = {
  position: Address;
  owner: Address;
  market: Address;
  outcome: number;
  processor: Address;
  mark: bigint;
  cut: boolean;
  sharesBefore: bigint;
  sharesAfter: bigint;
  marginBefore: bigint;
  marginAfter: bigint;
  payout: bigint;
  unpaidLoss: bigint;
  atRiskPositions: number;
  ts: bigint;
};

export type ClosingProcessedEventArgs = {
  position: Address | HasAddress;
  owner: Address | HasAddress;
  market: Address | HasAddress;
  outcome: number;
  processor: Address | HasAddress;
  mark: number | bigint;
  cut: boolean;
  sharesBefore: number | bigint;
  sharesAfter: number | bigint;
  marginBefore: number | bigint;
  marginAfter: number | bigint;
  payout: number | bigint;
  unpaidLoss: number | bigint;
  atRiskPositions: number;
  ts: number | bigint;
};

export function getClosingProcessedEventEncoder(): FixedSizeEncoder<ClosingProcessedEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["outcome", getU8Encoder()],
      ["processor", getAddressEncoder()],
      ["mark", getU64Encoder()],
      ["cut", getBooleanEncoder()],
      ["sharesBefore", getU64Encoder()],
      ["sharesAfter", getU64Encoder()],
      ["marginBefore", getU64Encoder()],
      ["marginAfter", getU64Encoder()],
      ["payout", getU64Encoder()],
      ["unpaidLoss", getU64Encoder()],
      ["atRiskPositions", getU32Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(CLOSING_PROCESSED_EVENT_DISCRIMINATOR)],
  );
}

export function getClosingProcessedEventDecoder(): FixedSizeDecoder<ClosingProcessedEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["owner", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["outcome", getU8Decoder()],
      ["processor", getAddressDecoder()],
      ["mark", getU64Decoder()],
      ["cut", getBooleanDecoder()],
      ["sharesBefore", getU64Decoder()],
      ["sharesAfter", getU64Decoder()],
      ["marginBefore", getU64Decoder()],
      ["marginAfter", getU64Decoder()],
      ["payout", getU64Decoder()],
      ["unpaidLoss", getU64Decoder()],
      ["atRiskPositions", getU32Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(CLOSING_PROCESSED_EVENT_DISCRIMINATOR)],
  );
}

export function getClosingProcessedEventCodec(): FixedSizeCodec<
  ClosingProcessedEventArgs,
  ClosingProcessedEvent
> {
  return combineCodec(
    getClosingProcessedEventEncoder(),
    getClosingProcessedEventDecoder(),
  );
}

export function parseClosingProcessedEvent(
  data: ReadonlyUint8Array | Uint8Array,
): ClosingProcessedEvent {
  if (containsBytes(data, CLOSING_PROCESSED_EVENT_DISCRIMINATOR, 0)) {
    return getClosingProcessedEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "ClosingProcessedEvent" event discriminators.',
  );
}
