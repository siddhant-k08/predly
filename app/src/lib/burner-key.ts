import { createKeyPairSignerFromPrivateKeyBytes, getAddressEncoder, getBase58Decoder } from "@solana/kit";

export async function burnerSecretKey(seed: Uint8Array): Promise<string> {
  const signer = await createKeyPairSignerFromPrivateKeyBytes(seed);
  return getBase58Decoder().decode(Uint8Array.from([...seed, ...getAddressEncoder().encode(signer.address)]));
}
