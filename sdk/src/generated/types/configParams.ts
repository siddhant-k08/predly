import {
  combineCodec,
  getAddressDecoder,
  getAddressEncoder,
  getArrayDecoder,
  getArrayEncoder,
  getBooleanDecoder,
  getBooleanEncoder,
  getStructDecoder,
  getStructEncoder,
  getU16Decoder,
  getU16Encoder,
  getU32Decoder,
  getU32Encoder,
  getU64Decoder,
  getU64Encoder,
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type HasAddress,
} from "@solana/kit";
import {
  getMarginStepDecoder,
  getMarginStepEncoder,
  type MarginStep,
  type MarginStepArgs,
} from ".";

export type ConfigParams = {
  operator: Address;
  priceSigner: Address;
  maxLeverageBps: number;
  entryMarginBps: number;
  marginSteps: Array<MarginStep>;
  oiMarginStartBps: number;
  oiMarginAddonBps: number;
  maintMarginBps: number;
  openFeeBps: number;
  profitFeeBps: number;
  protocolShareBps: number;
  holdingFeeBpsPerDay: number;
  marketCapBps: number;
  maxPriceAgeSecs: number;
  settleWindowSecs: number;
  closingWindowSecs: number;
  liqFloor: number;
  liqFloorEntryBps: number;
  liqTargetBps: number;
  liqPenaltyBps: number;
  liqMinRemainingBps: number;
  liqMinPartialValue: bigint;
  liqPartial: boolean;
  insuranceFeeBps: number;
  insurancePenaltyBps: number;
  minMargin: bigint;
  faucetDailyLimit: bigint;
  sideCapBps: number;
  minHoldSecs: number;
  minOpenPrice: number;
  maxOpenPrice: number;
};

export type ConfigParamsArgs = {
  operator: Address | HasAddress;
  priceSigner: Address | HasAddress;
  maxLeverageBps: number;
  entryMarginBps: number;
  marginSteps: Array<MarginStepArgs>;
  oiMarginStartBps: number;
  oiMarginAddonBps: number;
  maintMarginBps: number;
  openFeeBps: number;
  profitFeeBps: number;
  protocolShareBps: number;
  holdingFeeBpsPerDay: number;
  marketCapBps: number;
  maxPriceAgeSecs: number;
  settleWindowSecs: number;
  closingWindowSecs: number;
  liqFloor: number;
  liqFloorEntryBps: number;
  liqTargetBps: number;
  liqPenaltyBps: number;
  liqMinRemainingBps: number;
  liqMinPartialValue: number | bigint;
  liqPartial: boolean;
  insuranceFeeBps: number;
  insurancePenaltyBps: number;
  minMargin: number | bigint;
  faucetDailyLimit: number | bigint;
  sideCapBps: number;
  minHoldSecs: number;
  minOpenPrice: number;
  maxOpenPrice: number;
};

export function getConfigParamsEncoder(): FixedSizeEncoder<ConfigParamsArgs> {
  return getStructEncoder([
    ["operator", getAddressEncoder()],
    ["priceSigner", getAddressEncoder()],
    ["maxLeverageBps", getU32Encoder()],
    ["entryMarginBps", getU16Encoder()],
    ["marginSteps", getArrayEncoder(getMarginStepEncoder(), { size: 3 })],
    ["oiMarginStartBps", getU16Encoder()],
    ["oiMarginAddonBps", getU16Encoder()],
    ["maintMarginBps", getU16Encoder()],
    ["openFeeBps", getU16Encoder()],
    ["profitFeeBps", getU16Encoder()],
    ["protocolShareBps", getU16Encoder()],
    ["holdingFeeBpsPerDay", getU16Encoder()],
    ["marketCapBps", getU16Encoder()],
    ["maxPriceAgeSecs", getU16Encoder()],
    ["settleWindowSecs", getU32Encoder()],
    ["closingWindowSecs", getU32Encoder()],
    ["liqFloor", getU32Encoder()],
    ["liqFloorEntryBps", getU16Encoder()],
    ["liqTargetBps", getU16Encoder()],
    ["liqPenaltyBps", getU16Encoder()],
    ["liqMinRemainingBps", getU16Encoder()],
    ["liqMinPartialValue", getU64Encoder()],
    ["liqPartial", getBooleanEncoder()],
    ["insuranceFeeBps", getU16Encoder()],
    ["insurancePenaltyBps", getU16Encoder()],
    ["minMargin", getU64Encoder()],
    ["faucetDailyLimit", getU64Encoder()],
    ["sideCapBps", getU16Encoder()],
    ["minHoldSecs", getU32Encoder()],
    ["minOpenPrice", getU32Encoder()],
    ["maxOpenPrice", getU32Encoder()],
  ]);
}

export function getConfigParamsDecoder(): FixedSizeDecoder<ConfigParams> {
  return getStructDecoder([
    ["operator", getAddressDecoder()],
    ["priceSigner", getAddressDecoder()],
    ["maxLeverageBps", getU32Decoder()],
    ["entryMarginBps", getU16Decoder()],
    ["marginSteps", getArrayDecoder(getMarginStepDecoder(), { size: 3 })],
    ["oiMarginStartBps", getU16Decoder()],
    ["oiMarginAddonBps", getU16Decoder()],
    ["maintMarginBps", getU16Decoder()],
    ["openFeeBps", getU16Decoder()],
    ["profitFeeBps", getU16Decoder()],
    ["protocolShareBps", getU16Decoder()],
    ["holdingFeeBpsPerDay", getU16Decoder()],
    ["marketCapBps", getU16Decoder()],
    ["maxPriceAgeSecs", getU16Decoder()],
    ["settleWindowSecs", getU32Decoder()],
    ["closingWindowSecs", getU32Decoder()],
    ["liqFloor", getU32Decoder()],
    ["liqFloorEntryBps", getU16Decoder()],
    ["liqTargetBps", getU16Decoder()],
    ["liqPenaltyBps", getU16Decoder()],
    ["liqMinRemainingBps", getU16Decoder()],
    ["liqMinPartialValue", getU64Decoder()],
    ["liqPartial", getBooleanDecoder()],
    ["insuranceFeeBps", getU16Decoder()],
    ["insurancePenaltyBps", getU16Decoder()],
    ["minMargin", getU64Decoder()],
    ["faucetDailyLimit", getU64Decoder()],
    ["sideCapBps", getU16Decoder()],
    ["minHoldSecs", getU32Decoder()],
    ["minOpenPrice", getU32Decoder()],
    ["maxOpenPrice", getU32Decoder()],
  ]);
}

export function getConfigParamsCodec(): FixedSizeCodec<
  ConfigParamsArgs,
  ConfigParams
> {
  return combineCodec(getConfigParamsEncoder(), getConfigParamsDecoder());
}
