import {
  assertAccountExists,
  assertAccountsExist,
  combineCodec,
  decodeAccount,
  fetchEncodedAccount,
  fetchEncodedAccounts,
  fixDecoderSize,
  fixEncoderSize,
  getAddressDecoder,
  getAddressEncoder,
  getBytesDecoder,
  getBytesEncoder,
  getI64Decoder,
  getI64Encoder,
  getStructDecoder,
  getStructEncoder,
  getU128Decoder,
  getU128Encoder,
  getU64Decoder,
  getU64Encoder,
  getU8Decoder,
  getU8Encoder,
  transformEncoder,
  type Account,
  type Address,
  type ClientWithRpc,
  type EncodedAccount,
  type FetchAccountConfig,
  type FetchAccountsConfig,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type GetAccountInfoApi,
  type GetMultipleAccountsApi,
  type HasAddress,
  type MaybeAccount,
  type MaybeEncodedAccount,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  getBorrowCurveDecoder,
  getBorrowCurveEncoder,
  getKeeperRewardDecoder,
  getKeeperRewardEncoder,
  type BorrowCurve,
  type BorrowCurveArgs,
  type KeeperReward,
  type KeeperRewardArgs,
} from "../types";

export const POOL_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  241, 154, 109, 4, 17, 177, 109, 188,
]);

export function getPoolDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(POOL_DISCRIMINATOR);
}

export type Pool = {
  discriminator: ReadonlyUint8Array;
  vault: Address;
  insuranceVault: Address;
  lpMint: Address;
  lpAssets: bigint;
  reserved: bigint;
  totalMargin: bigint;
  protocolFees: bigint;
  insurance: bigint;
  openPositions: bigint;
  totalVolume: bigint;
  bump: number;
  vaultBump: number;
  lpMintBump: number;
  insuranceBump: number;
  borrowIndex: bigint;
  borrowIndexTs: bigint;
  borrow: BorrowCurve;
  keeperReward: KeeperReward;
};

export type PoolArgs = {
  vault: Address | HasAddress;
  insuranceVault: Address | HasAddress;
  lpMint: Address | HasAddress;
  lpAssets: number | bigint;
  reserved: number | bigint;
  totalMargin: number | bigint;
  protocolFees: number | bigint;
  insurance: number | bigint;
  openPositions: number | bigint;
  totalVolume: number | bigint;
  bump: number;
  vaultBump: number;
  lpMintBump: number;
  insuranceBump: number;
  borrowIndex: number | bigint;
  borrowIndexTs: number | bigint;
  borrow: BorrowCurveArgs;
  keeperReward: KeeperRewardArgs;
};

export function getPoolEncoder(): FixedSizeEncoder<PoolArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["vault", getAddressEncoder()],
      ["insuranceVault", getAddressEncoder()],
      ["lpMint", getAddressEncoder()],
      ["lpAssets", getU64Encoder()],
      ["reserved", getU64Encoder()],
      ["totalMargin", getU64Encoder()],
      ["protocolFees", getU64Encoder()],
      ["insurance", getU64Encoder()],
      ["openPositions", getU64Encoder()],
      ["totalVolume", getU64Encoder()],
      ["bump", getU8Encoder()],
      ["vaultBump", getU8Encoder()],
      ["lpMintBump", getU8Encoder()],
      ["insuranceBump", getU8Encoder()],
      ["borrowIndex", getU128Encoder()],
      ["borrowIndexTs", getI64Encoder()],
      ["borrow", getBorrowCurveEncoder()],
      ["keeperReward", getKeeperRewardEncoder()],
    ]),
    (value) => ({ ...value, discriminator: POOL_DISCRIMINATOR }),
  );
}

export function getPoolDecoder(): FixedSizeDecoder<Pool> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["vault", getAddressDecoder()],
    ["insuranceVault", getAddressDecoder()],
    ["lpMint", getAddressDecoder()],
    ["lpAssets", getU64Decoder()],
    ["reserved", getU64Decoder()],
    ["totalMargin", getU64Decoder()],
    ["protocolFees", getU64Decoder()],
    ["insurance", getU64Decoder()],
    ["openPositions", getU64Decoder()],
    ["totalVolume", getU64Decoder()],
    ["bump", getU8Decoder()],
    ["vaultBump", getU8Decoder()],
    ["lpMintBump", getU8Decoder()],
    ["insuranceBump", getU8Decoder()],
    ["borrowIndex", getU128Decoder()],
    ["borrowIndexTs", getI64Decoder()],
    ["borrow", getBorrowCurveDecoder()],
    ["keeperReward", getKeeperRewardDecoder()],
  ]);
}

export function getPoolCodec(): FixedSizeCodec<PoolArgs, Pool> {
  return combineCodec(getPoolEncoder(), getPoolDecoder());
}

export function decodePool<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress>,
): Account<Pool, TAddress>;
export function decodePool<TAddress extends string = string>(
  encodedAccount: MaybeEncodedAccount<TAddress>,
): MaybeAccount<Pool, TAddress>;
export function decodePool<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress> | MaybeEncodedAccount<TAddress>,
): Account<Pool, TAddress> | MaybeAccount<Pool, TAddress> {
  return decodeAccount(
    encodedAccount as MaybeEncodedAccount<TAddress>,
    getPoolDecoder(),
  );
}

export async function fetchPool<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<Account<Pool, TAddress>> {
  const maybeAccount = await fetchMaybePool(rpc, address, config);
  assertAccountExists(maybeAccount);
  return maybeAccount;
}

export async function fetchMaybePool<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<MaybeAccount<Pool, TAddress>> {
  const maybeAccount = await fetchEncodedAccount(
    "rpc" in rpc ? rpc.rpc : rpc,
    typeof address === "string" ? address : address.address,
    config,
  );
  return decodePool(maybeAccount);
}

export async function fetchAllPool(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<Account<Pool>[]> {
  const maybeAccounts = await fetchAllMaybePool(rpc, addresses, config);
  assertAccountsExist(maybeAccounts);
  return maybeAccounts;
}

export async function fetchAllMaybePool(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<MaybeAccount<Pool>[]> {
  const maybeAccounts = await fetchEncodedAccounts(
    "rpc" in rpc ? rpc.rpc : rpc,
    addresses.map((a) => (typeof a === "string" ? a : a.address)),
    config,
  );
  return maybeAccounts.map((maybeAccount) => decodePool(maybeAccount));
}

export function getPoolSize(): number {
  return 214;
}
