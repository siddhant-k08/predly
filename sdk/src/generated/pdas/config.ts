import {
  getBytesEncoder,
  getProgramDerivedAddress,
  type Address,
  type HasAddress,
  type ProgramDerivedAddress,
} from "@solana/kit";

export async function findConfigPda(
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
      getBytesEncoder().encode(new Uint8Array([99, 111, 110, 102, 105, 103])),
    ],
  });
}
