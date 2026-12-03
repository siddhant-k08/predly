import {
  getUtf8Encoder,
  type Address,
  type ReadonlyUint8Array,
} from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  findClaimPda,
  findConfigPda,
  findInsuranceVaultPda,
  findLpMintPda,
  findMarketPda,
  findMintAuthorityPda,
  findPoolPda,
  findPositionPda,
  findVaultPda,
  VAULT_PROGRAM_ADDRESS,
} from "./generated";

export type ProtocolAddresses = {
  programAddress: Address;
  config: Address;
  pool: Address;
  vault: Address;
  insuranceVault: Address;
  lpMint: Address;
  mintAuthority: Address;
};

const cache = new Map<string, Promise<ProtocolAddresses>>();

export function getProtocolAddresses(
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<ProtocolAddresses> {
  let hit = cache.get(programAddress);
  if (!hit) {
    const cfg = { programAddress };
    hit = Promise.all([
      findConfigPda(cfg),
      findPoolPda(cfg),
      findVaultPda(cfg),
      findInsuranceVaultPda(cfg),
      findLpMintPda(cfg),
      findMintAuthorityPda(cfg),
    ]).then(([[config], [pool], [vault], [insuranceVault], [lpMint], [mintAuthority]]) => ({
      programAddress,
      config,
      pool,
      vault,
      insuranceVault,
      lpMint,
      mintAuthority,
    }));
    cache.set(programAddress, hit);
  }
  return hit;
}

export async function marketIdFor(source: number, sourceId: string): Promise<Uint8Array> {
  const idBytes = getUtf8Encoder().encode(sourceId);
  const input = new Uint8Array(1 + idBytes.length);
  input[0] = source;
  input.set(idBytes, 1);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", input);
  return new Uint8Array(digest);
}

export async function findMarketAddress(
  source: number,
  sourceId: string,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Address> {
  const marketId = await marketIdFor(source, sourceId);
  const [address] = await findMarketPda({ marketId }, { programAddress });
  return address;
}

export async function findMarketAddressFromId(
  marketId: ReadonlyUint8Array,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Address> {
  const [address] = await findMarketPda({ marketId }, { programAddress });
  return address;
}

export async function findPositionAddress(
  owner: Address,
  market: Address,
  nonce: bigint,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Address> {
  const [address] = await findPositionPda({ owner, market, nonce }, { programAddress });
  return address;
}

export async function findFaucetClaimAddress(
  user: Address,
  programAddress: Address = VAULT_PROGRAM_ADDRESS,
): Promise<Address> {
  const [address] = await findClaimPda({ user }, { programAddress });
  return address;
}

export async function findAta(owner: Address, mint: Address): Promise<Address> {
  const [address] = await findAssociatedTokenPda({
    owner,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  return address;
}

export function newPositionNonce(): bigint {
  return BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
}
