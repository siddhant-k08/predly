import {
  combineCodec,
  containsBytes,
  fixEncoderSize,
  getBytesEncoder,
  getConstantDecoder,
  getConstantEncoder,
  getHiddenPrefixDecoder,
  getHiddenPrefixEncoder,
  getI64Decoder,
  getI64Encoder,
  getStructDecoder,
  getStructEncoder,
  getU8Decoder,
  getU8Encoder,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  getRiskTierDecoder,
  getRiskTierEncoder,
  type RiskTier,
  type RiskTierArgs,
} from "../types";

export const RISK_TIER_SET_EVENT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([254, 237, 146, 201, 161, 231, 131, 204]);

export function getRiskTierSetEventDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    RISK_TIER_SET_EVENT_DISCRIMINATOR,
  );
}

export type RiskTierSetEvent = { index: number; tier: RiskTier; ts: bigint };

export type RiskTierSetEventArgs = {
  index: number;
  tier: RiskTierArgs;
  ts: number | bigint;
};

export function getRiskTierSetEventEncoder(): FixedSizeEncoder<RiskTierSetEventArgs> {
  return getHiddenPrefixEncoder(
    getStructEncoder([
      ["index", getU8Encoder()],
      ["tier", getRiskTierEncoder()],
      ["ts", getI64Encoder()],
    ]),
    [getConstantEncoder(RISK_TIER_SET_EVENT_DISCRIMINATOR)],
  );
}

export function getRiskTierSetEventDecoder(): FixedSizeDecoder<RiskTierSetEvent> {
  return getHiddenPrefixDecoder(
    getStructDecoder([
      ["index", getU8Decoder()],
      ["tier", getRiskTierDecoder()],
      ["ts", getI64Decoder()],
    ]),
    [getConstantDecoder(RISK_TIER_SET_EVENT_DISCRIMINATOR)],
  );
}

export function getRiskTierSetEventCodec(): FixedSizeCodec<
  RiskTierSetEventArgs,
  RiskTierSetEvent
> {
  return combineCodec(
    getRiskTierSetEventEncoder(),
    getRiskTierSetEventDecoder(),
  );
}

export function parseRiskTierSetEvent(
  data: ReadonlyUint8Array | Uint8Array,
): RiskTierSetEvent {
  if (containsBytes(data, RISK_TIER_SET_EVENT_DISCRIMINATOR, 0)) {
    return getRiskTierSetEventDecoder().decode(data);
  }
  throw new Error(
    'The provided data does not match the "RiskTierSetEvent" event discriminators.',
  );
}
