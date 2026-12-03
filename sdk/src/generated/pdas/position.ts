import {
  getAddressEncoder,
  getBytesEncoder,
  getProgramDerivedAddress,
  getU64Encoder,
  type Address,
  type HasAddress,
  type ProgramDerivedAddress,
} from "@solana/kit";

export type PositionSeeds = {
  owner: Address | HasAddress;
  market: Address | HasAddress;
  nonce: number | bigint;
};

export async function findPositionPda(
  seeds: PositionSeeds,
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
      getBytesEncoder().encode(
        new Uint8Array([112, 111, 115, 105, 116, 105, 111, 110]),
      ),
      getAddressEncoder().encode(seeds.owner),
      getAddressEncoder().encode(seeds.market),
      getU64Encoder().encode(seeds.nonce),
    ],
  });
}
