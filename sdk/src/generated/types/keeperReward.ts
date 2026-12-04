import {
  combineCodec,
  getStructDecoder,
  getStructEncoder,
  getU16Decoder,
  getU16Encoder,
  getU64Decoder,
  getU64Encoder,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
} from "@solana/kit";

export type KeeperReward = { amount: bigint; capBps: number };

export type KeeperRewardArgs = { amount: number | bigint; capBps: number };

export function getKeeperRewardEncoder(): FixedSizeEncoder<KeeperRewardArgs> {
  return getStructEncoder([
    ["amount", getU64Encoder()],
    ["capBps", getU16Encoder()],
  ]);
}

export function getKeeperRewardDecoder(): FixedSizeDecoder<KeeperReward> {
  return getStructDecoder([
    ["amount", getU64Decoder()],
    ["capBps", getU16Decoder()],
  ]);
}

export function getKeeperRewardCodec(): FixedSizeCodec<
  KeeperRewardArgs,
  KeeperReward
> {
  return combineCodec(getKeeperRewardEncoder(), getKeeperRewardDecoder());
}
