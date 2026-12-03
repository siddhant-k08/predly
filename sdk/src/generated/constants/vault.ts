import type { ReadonlyUint8Array } from "@solana/kit";

export const B_P_S: bigint = 10000n;

export const CONFIG_SEED: ReadonlyUint8Array = new Uint8Array([
  99, 111, 110, 102, 105, 103,
]);

export const FAUCET_SEED: ReadonlyUint8Array = new Uint8Array([
  102, 97, 117, 99, 101, 116,
]);

export const LP_MINT_SEED: ReadonlyUint8Array = new Uint8Array([
  108, 112, 95, 109, 105, 110, 116,
]);

export const MARKET_SEED: ReadonlyUint8Array = new Uint8Array([
  109, 97, 114, 107, 101, 116,
]);

export const MINT_AUTHORITY_SEED: ReadonlyUint8Array = new Uint8Array([
  109, 105, 110, 116, 95, 97, 117, 116, 104, 111, 114, 105, 116, 121,
]);

export const POOL_SEED: ReadonlyUint8Array = new Uint8Array([
  112, 111, 111, 108,
]);

export const POSITION_SEED: ReadonlyUint8Array = new Uint8Array([
  112, 111, 115, 105, 116, 105, 111, 110,
]);

export const PRICE_SCALE: bigint = 1000000n;

export const VAULT_SEED: ReadonlyUint8Array = new Uint8Array([
  118, 97, 117, 108, 116,
]);
