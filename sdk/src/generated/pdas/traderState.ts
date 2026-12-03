import {
  getAddressEncoder,
  getBytesEncoder,
  getProgramDerivedAddress,
  type Address,
  type HasAddress,
  type ProgramDerivedAddress,
} from "@solana/kit";

export type TraderStateSeeds = {
  owner: Address | HasAddress;
};

export async function findTraderStatePda(
  seeds: TraderStateSeeds,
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
      getBytesEncoder().encode(new Uint8Array([116, 114, 97, 100, 101, 114])),
      getAddressEncoder().encode(seeds.owner),
    ],
  });
}
