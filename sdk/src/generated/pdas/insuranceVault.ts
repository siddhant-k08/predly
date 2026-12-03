import {
  getBytesEncoder,
  getProgramDerivedAddress,
  type Address,
  type HasAddress,
  type ProgramDerivedAddress,
} from "@solana/kit";

export async function findInsuranceVaultPda(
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
        new Uint8Array([105, 110, 115, 117, 114, 97, 110, 99, 101]),
      ),
    ],
  });
}
