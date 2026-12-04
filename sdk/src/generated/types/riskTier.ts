import {
  combineCodec,
  getArrayDecoder,
  getArrayEncoder,
  getStructDecoder,
  getStructEncoder,
  getU16Decoder,
  getU16Encoder,
  getU32Decoder,
  getU32Encoder,
  getU64Decoder,
  getU64Encoder,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
} from "@solana/kit";
import {
  getMarginStepDecoder,
  getMarginStepEncoder,
  type MarginStep,
  type MarginStepArgs,
} from ".";

export type RiskTier = {
  maxLeverageBps: number;
  entryMarginBps: number;
  marginSteps: Array<MarginStep>;
  maintMarginBps: number;
  marketCapBps: number;
  sideCapBps: number;
  liqFloorEntryBps: number;
  liqTargetBps: number;
  liqPenaltyBps: number;
  insuranceCap: bigint;
};

export type RiskTierArgs = {
  maxLeverageBps: number;
  entryMarginBps: number;
  marginSteps: Array<MarginStepArgs>;
  maintMarginBps: number;
  marketCapBps: number;
  sideCapBps: number;
  liqFloorEntryBps: number;
  liqTargetBps: number;
  liqPenaltyBps: number;
  insuranceCap: number | bigint;
};

export function getRiskTierEncoder(): FixedSizeEncoder<RiskTierArgs> {
  return getStructEncoder([
    ["maxLeverageBps", getU32Encoder()],
    ["entryMarginBps", getU16Encoder()],
    ["marginSteps", getArrayEncoder(getMarginStepEncoder(), { size: 3 })],
    ["maintMarginBps", getU16Encoder()],
    ["marketCapBps", getU16Encoder()],
    ["sideCapBps", getU16Encoder()],
    ["liqFloorEntryBps", getU16Encoder()],
    ["liqTargetBps", getU16Encoder()],
    ["liqPenaltyBps", getU16Encoder()],
    ["insuranceCap", getU64Encoder()],
  ]);
}

export function getRiskTierDecoder(): FixedSizeDecoder<RiskTier> {
  return getStructDecoder([
    ["maxLeverageBps", getU32Decoder()],
    ["entryMarginBps", getU16Decoder()],
    ["marginSteps", getArrayDecoder(getMarginStepDecoder(), { size: 3 })],
    ["maintMarginBps", getU16Decoder()],
    ["marketCapBps", getU16Decoder()],
    ["sideCapBps", getU16Decoder()],
    ["liqFloorEntryBps", getU16Decoder()],
    ["liqTargetBps", getU16Decoder()],
    ["liqPenaltyBps", getU16Decoder()],
    ["insuranceCap", getU64Decoder()],
  ]);
}

export function getRiskTierCodec(): FixedSizeCodec<RiskTierArgs, RiskTier> {
  return combineCodec(getRiskTierEncoder(), getRiskTierDecoder());
}
