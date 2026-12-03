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

export const INSURANCE_DRAWN_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([247, 66, 11, 63, 111, 58, 96, 84]);

export function getInsuranceDrawnEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    INSURANCE_DRAWN_EVENT_DISCRIMINATOR,
  );
}

export type InsuranceDrawnEvent = {
  position: Address;
  market: Address;
  shortfall: bigint;
  drawn: bigint;
  insuranceAfter: bigint;
  ts: bigint;
};

export type InsuranceDrawnEventArgs = {
  position: Address | HasAddress;
  market: Address | HasAddress;
  shortfall: number | bigint;
  drawn: number | bigint;
  insuranceAfter: number | bigint;
  ts: number | bigint;
};

export function getInsuranceDrawnEventEncoder(): FixedSizeEncoder<InsuranceDrawnEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["position", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["shortfall", getU64Encoder()],
      ["drawn", getU64Encoder()],
      ["insuranceAfter", getU64Encoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(INSURANCE_DRAWN_EVENT_DISCRIMINATOR)],
  );
}

export function getInsuranceDrawnEventDecoder(): FixedSizeDecoder<InsuranceDrawnEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["position", getAddressDecoder()],
      ["market", getAddressDecoder()],
      ["shortfall", getU64Decoder()],
      ["drawn", getU64Decoder()],
      ["insuranceAfter", getU64Decoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(INSURANCE_DRAWN_EVENT_DISCRIMINATOR)],
  );
}

export function getInsuranceDrawnEventCodec(): FixedSizeCodec<
  InsuranceDrawnEventArgs,
  InsuranceDrawnEvent
> {
  return combineCodec(
    getInsuranceDrawnEventEncoder(),
    getInsuranceDrawnEventDecoder(),
  );
}

export function parseInsuranceDrawnEvent(
  data: ReadonlyUint8Array | Uint8Array,
): InsuranceDrawnEvent {
  if (containsBytes(data, INSURANCE_DRAWN_EVENT_DISCRIMINATOR, 0)) {
    return getInsuranceDrawnEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "InsuranceDrawnEvent" event discriminators.',
  );
}
