import {
  combineCodec,
  getStructDecoder,
  getStructEncoder,
  getU16Decoder,
  getU16Encoder,
  getU32Decoder,
  getU32Encoder,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
} from "@solana/kit";

export type MarginStep = { withinSecs: number; marginBps: number };

export type MarginStepArgs = MarginStep;

export function getMarginStepEncoder(): FixedSizeEncoder<MarginStepArgs> {
  return getStructEncoder([
    ["withinSecs", getU32Encoder()],
    ["marginBps", getU16Encoder()],
  ]);
}

export function getMarginStepDecoder(): FixedSizeDecoder<MarginStep> {
  return getStructDecoder([
    ["withinSecs", getU32Decoder()],
    ["marginBps", getU16Decoder()],
  ]);
}

export function getMarginStepCodec(): FixedSizeCodec<
  MarginStepArgs,
  MarginStep
> {
  return combineCodec(getMarginStepEncoder(), getMarginStepDecoder());
}
