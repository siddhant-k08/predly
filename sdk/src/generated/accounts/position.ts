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
  getU32Decoder,
  getU32Encoder,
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

export const POSITION_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  170, 188, 143, 228, 122, 64, 247, 208,
]);

export function getPositionDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(POSITION_DISCRIMINATOR);
}

export type Position = {
  discriminator: ReadonlyUint8Array;
  owner: Address;
  market: Address;
  rentPayer: Address;
  nonce: bigint;
  outcome: number;
  bump: number;
  shares: bigint;
  entryPrice: bigint;
  notional: bigint;
  margin: bigint;
  maxPayout: bigint;
  openFee: bigint;
  holdingFeePaid: bigint;
  marginAdded: bigint;
  leverageBps: number;
  openedTs: bigint;
  lastFeeTs: bigint;
  borrowIndex: bigint;
  lastQuoteTs: bigint;
};

export type PositionArgs = {
  owner: Address | HasAddress;
  market: Address | HasAddress;
  rentPayer: Address | HasAddress;
  nonce: number | bigint;
  outcome: number;
  bump: number;
  shares: number | bigint;
  entryPrice: number | bigint;
  notional: number | bigint;
  margin: number | bigint;
  maxPayout: number | bigint;
  openFee: number | bigint;
  holdingFeePaid: number | bigint;
  marginAdded: number | bigint;
  leverageBps: number;
  openedTs: number | bigint;
  lastFeeTs: number | bigint;
  borrowIndex: number | bigint;
  lastQuoteTs: number | bigint;
};

export function getPositionEncoder(): FixedSizeEncoder<PositionArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["owner", getAddressEncoder()],
      ["market", getAddressEncoder()],
      ["rentPayer", getAddressEncoder()],
      ["nonce", getU64Encoder()],
      ["outcome", getU8Encoder()],
      ["bump", getU8Encoder()],
      ["shares", getU64Encoder()],
      ["entryPrice", getU64Encoder()],
      ["notional", getU64Encoder()],
      ["margin", getU64Encoder()],
      ["maxPayout", getU64Encoder()],
      ["openFee", getU64Encoder()],
      ["holdingFeePaid", getU64Encoder()],
      ["marginAdded", getU64Encoder()],
      ["leverageBps", getU32Encoder()],
      ["openedTs", getI64Encoder()],
      ["lastFeeTs", getI64Encoder()],
      ["borrowIndex", getU128Encoder()],
      ["lastQuoteTs", getI64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: POSITION_DISCRIMINATOR }),
  );
}

export function getPositionDecoder(): FixedSizeDecoder<Position> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["owner", getAddressDecoder()],
    ["market", getAddressDecoder()],
    ["rentPayer", getAddressDecoder()],
    ["nonce", getU64Decoder()],
    ["outcome", getU8Decoder()],
    ["bump", getU8Decoder()],
    ["shares", getU64Decoder()],
    ["entryPrice", getU64Decoder()],
    ["notional", getU64Decoder()],
    ["margin", getU64Decoder()],
    ["maxPayout", getU64Decoder()],
    ["openFee", getU64Decoder()],
    ["holdingFeePaid", getU64Decoder()],
    ["marginAdded", getU64Decoder()],
    ["leverageBps", getU32Decoder()],
    ["openedTs", getI64Decoder()],
    ["lastFeeTs", getI64Decoder()],
    ["borrowIndex", getU128Decoder()],
    ["lastQuoteTs", getI64Decoder()],
  ]);
}

export function getPositionCodec(): FixedSizeCodec<PositionArgs, Position> {
  return combineCodec(getPositionEncoder(), getPositionDecoder());
}

export function decodePosition<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress>,
): Account<Position, TAddress>;
export function decodePosition<TAddress extends string = string>(
  encodedAccount: MaybeEncodedAccount<TAddress>,
): MaybeAccount<Position, TAddress>;
export function decodePosition<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress> | MaybeEncodedAccount<TAddress>,
): Account<Position, TAddress> | MaybeAccount<Position, TAddress> {
  return decodeAccount(
    encodedAccount as MaybeEncodedAccount<TAddress>,
    getPositionDecoder(),
  );
}

export async function fetchPosition<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<Account<Position, TAddress>> {
  const maybeAccount = await fetchMaybePosition(rpc, address, config);
  assertAccountExists(maybeAccount);
  return maybeAccount;
}

export async function fetchMaybePosition<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<MaybeAccount<Position, TAddress>> {
  const maybeAccount = await fetchEncodedAccount(
    "rpc" in rpc ? rpc.rpc : rpc,
    typeof address === "string" ? address : address.address,
    config,
  );
  return decodePosition(maybeAccount);
}

export async function fetchAllPosition(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<Account<Position>[]> {
  const maybeAccounts = await fetchAllMaybePosition(rpc, addresses, config);
  assertAccountsExist(maybeAccounts);
  return maybeAccounts;
}

export async function fetchAllMaybePosition(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<MaybeAccount<Position>[]> {
  const maybeAccounts = await fetchEncodedAccounts(
    "rpc" in rpc ? rpc.rpc : rpc,
    addresses.map((a) => (typeof a === "string" ? a : a.address)),
    config,
  );
  return maybeAccounts.map((maybeAccount) => decodePosition(maybeAccount));
}

export function getPositionSize(): number {
  return 222;
}
