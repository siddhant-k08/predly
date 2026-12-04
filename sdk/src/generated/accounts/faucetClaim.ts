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

export const FAUCET_CLAIM_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  88, 39, 189, 221, 15, 215, 24, 248,
]);

export function getFaucetClaimDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    FAUCET_CLAIM_DISCRIMINATOR,
  );
}

export type FaucetClaim = {
  discriminator: ReadonlyUint8Array;
  user: Address;
  windowStart: bigint;
  mintedToday: bigint;
  bump: number;
};

export type FaucetClaimArgs = {
  user: Address | HasAddress;
  windowStart: number | bigint;
  mintedToday: number | bigint;
  bump: number;
};

export function getFaucetClaimEncoder(): FixedSizeEncoder<FaucetClaimArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["user", getAddressEncoder()],
      ["windowStart", getI64Encoder()],
      ["mintedToday", getU64Encoder()],
      ["bump", getU8Encoder()],
    ]),
    (value) => ({ ...value, discriminator: FAUCET_CLAIM_DISCRIMINATOR }),
  );
}

export function getFaucetClaimDecoder(): FixedSizeDecoder<FaucetClaim> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["user", getAddressDecoder()],
    ["windowStart", getI64Decoder()],
    ["mintedToday", getU64Decoder()],
    ["bump", getU8Decoder()],
  ]);
}

export function getFaucetClaimCodec(): FixedSizeCodec<
  FaucetClaimArgs,
  FaucetClaim
> {
  return combineCodec(getFaucetClaimEncoder(), getFaucetClaimDecoder());
}

export function decodeFaucetClaim<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress>,
): Account<FaucetClaim, TAddress>;
export function decodeFaucetClaim<TAddress extends string = string>(
  encodedAccount: MaybeEncodedAccount<TAddress>,
): MaybeAccount<FaucetClaim, TAddress>;
export function decodeFaucetClaim<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress> | MaybeEncodedAccount<TAddress>,
): Account<FaucetClaim, TAddress> | MaybeAccount<FaucetClaim, TAddress> {
  return decodeAccount(
    encodedAccount as MaybeEncodedAccount<TAddress>,
    getFaucetClaimDecoder(),
  );
}

export async function fetchFaucetClaim<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<Account<FaucetClaim, TAddress>> {
  const maybeAccount = await fetchMaybeFaucetClaim(rpc, address, config);
  assertAccountExists(maybeAccount);
  return maybeAccount;
}

export async function fetchMaybeFaucetClaim<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<MaybeAccount<FaucetClaim, TAddress>> {
  const maybeAccount = await fetchEncodedAccount(
    "rpc" in rpc ? rpc.rpc : rpc,
    typeof address === "string" ? address : address.address,
    config,
  );
  return decodeFaucetClaim(maybeAccount);
}

export async function fetchAllFaucetClaim(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<Account<FaucetClaim>[]> {
  const maybeAccounts = await fetchAllMaybeFaucetClaim(rpc, addresses, config);
  assertAccountsExist(maybeAccounts);
  return maybeAccounts;
}

export async function fetchAllMaybeFaucetClaim(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<MaybeAccount<FaucetClaim>[]> {
  const maybeAccounts = await fetchEncodedAccounts(
    "rpc" in rpc ? rpc.rpc : rpc,
    addresses.map((a) => (typeof a === "string" ? a : a.address)),
    config,
  );
  return maybeAccounts.map((maybeAccount) => decodeFaucetClaim(maybeAccount));
}

export function getFaucetClaimSize(): number {
  return 57;
}
