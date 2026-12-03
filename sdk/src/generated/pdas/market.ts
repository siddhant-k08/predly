import {
  fixEncoderSize,
  getBytesEncoder,
  getProgramDerivedAddress,
  type Address,
  type HasAddress,
  type ProgramDerivedAddress,
  type ReadonlyUint8Array,
} from "@solana/kit";

export type MarketSeeds = {
  marketId: ReadonlyUint8Array;
};

export async function findMarketPda(
  seeds: MarketSeeds,
  config: { programAddress?: Address | HasAddress | undefined } = {},
): Promise<ProgramDerivedAddress> {
  const {
    programAddress:
      programAddressInput = "K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni" as Address<"K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni">,
  } = config;
  const programAddress =
    typeof programAddressInput === "string"
      ? programAddressInput
      : programAddressInput.address;
  return await getProgramDerivedAddress({
    programAddress,
    seeds: [
      getBytesEncoder().encode(new Uint8Array([109, 97, 114, 107, 101, 116])),
      fixEncoderSize(getBytesEncoder(), 32).encode(seeds.marketId),
    ],
  });
}
