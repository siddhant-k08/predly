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

export const TRADER_STATE_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  124, 33, 101, 17, 158, 79, 26, 140,
]);

export function getTraderStateDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    TRADER_STATE_DISCRIMINATOR,
  );
}

export type TraderState = {
  discriminator: ReadonlyUint8Array;
  owner: Address;
  lastNonce: bigint;
  bump: number;
};

export type TraderStateArgs = {
  owner: Address | HasAddress;
  lastNonce: number | bigint;
  bump: number;
};

export function getTraderStateEncoder(): FixedSizeEncoder<TraderStateArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["owner", getAddressEncoder()],
      ["lastNonce", getU64Encoder()],
      ["bump", getU8Encoder()],
    ]),
    (value) => ({ ...value, discriminator: TRADER_STATE_DISCRIMINATOR }),
  );
}

export function getTraderStateDecoder(): FixedSizeDecoder<TraderState> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["owner", getAddressDecoder()],
    ["lastNonce", getU64Decoder()],
    ["bump", getU8Decoder()],
  ]);
}

export function getTraderStateCodec(): FixedSizeCodec<
  TraderStateArgs,
  TraderState
> {
  return combineCodec(getTraderStateEncoder(), getTraderStateDecoder());
}

export function decodeTraderState<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress>,
): Account<TraderState, TAddress>;
export function decodeTraderState<TAddress extends string = string>(
  encodedAccount: MaybeEncodedAccount<TAddress>,
): MaybeAccount<TraderState, TAddress>;
export function decodeTraderState<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress> | MaybeEncodedAccount<TAddress>,
): Account<TraderState, TAddress> | MaybeAccount<TraderState, TAddress> {
  return decodeAccount(
    encodedAccount as MaybeEncodedAccount<TAddress>,
    getTraderStateDecoder(),
  );
}

export async function fetchTraderState<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<Account<TraderState, TAddress>> {
  const maybeAccount = await fetchMaybeTraderState(rpc, address, config);
  assertAccountExists(maybeAccount);
  return maybeAccount;
}

export async function fetchMaybeTraderState<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<MaybeAccount<TraderState, TAddress>> {
  const maybeAccount = await fetchEncodedAccount(
    "rpc" in rpc ? rpc.rpc : rpc,
    typeof address === "string" ? address : address.address,
    config,
  );
  return decodeTraderState(maybeAccount);
}

export async function fetchAllTraderState(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<Account<TraderState>[]> {
  const maybeAccounts = await fetchAllMaybeTraderState(rpc, addresses, config);
  assertAccountsExist(maybeAccounts);
  return maybeAccounts;
}

export async function fetchAllMaybeTraderState(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<MaybeAccount<TraderState>[]> {
  const maybeAccounts = await fetchEncodedAccounts(
    "rpc" in rpc ? rpc.rpc : rpc,
    addresses.map((a) => (typeof a === "string" ? a : a.address)),
    config,
  );
  return maybeAccounts.map((maybeAccount) => decodeTraderState(maybeAccount));
}

export function getTraderStateSize(): number {
  return 49;
}
