import {
  combineCodec,
  getI64Decoder,
  getI64Encoder,
  getStructDecoder,
  getStructEncoder,
  getU16Decoder,
  getU16Encoder,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
} from "@solana/kit";

export type BorrowCurve = {
  startTs: bigint;
  minBpsPerDay: number;
  kinkUtilizationBps: number;
  kinkBpsPerDay: number;
  maxBpsPerDay: number;
};

export type BorrowCurveArgs = {
  startTs: number | bigint;
  minBpsPerDay: number;
  kinkUtilizationBps: number;
  kinkBpsPerDay: number;
  maxBpsPerDay: number;
};

export function getBorrowCurveEncoder(): FixedSizeEncoder<BorrowCurveArgs> {
  return getStructEncoder([
    ["startTs", getI64Encoder()],
    ["minBpsPerDay", getU16Encoder()],
    ["kinkUtilizationBps", getU16Encoder()],
    ["kinkBpsPerDay", getU16Encoder()],
    ["maxBpsPerDay", getU16Encoder()],
  ]);
}

export function getBorrowCurveDecoder(): FixedSizeDecoder<BorrowCurve> {
  return getStructDecoder([
    ["startTs", getI64Decoder()],
    ["minBpsPerDay", getU16Decoder()],
    ["kinkUtilizationBps", getU16Decoder()],
    ["kinkBpsPerDay", getU16Decoder()],
    ["maxBpsPerDay", getU16Decoder()],
  ]);
}

export function getBorrowCurveCodec(): FixedSizeCodec<
  BorrowCurveArgs,
  BorrowCurve
> {
  return combineCodec(getBorrowCurveEncoder(), getBorrowCurveDecoder());
}
