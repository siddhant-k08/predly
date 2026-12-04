import {
  addDecoderSizePrefix,
  addEncoderSizePrefix,
  assertAccountExists,
  assertAccountsExist,
  combineCodec,
  decodeAccount,
  fetchEncodedAccount,
  fetchEncodedAccounts,
  fixDecoderSize,
  fixEncoderSize,
  getArrayDecoder,
  getArrayEncoder,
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
  getUtf8Decoder,
  getUtf8Encoder,
  transformEncoder,
  type Account,
  type Address,
  type ClientWithRpc,
  type Codec,
  type Decoder,
  type EncodedAccount,
  type Encoder,
  type FetchAccountConfig,
  type FetchAccountsConfig,
  type GetAccountInfoApi,
  type GetMultipleAccountsApi,
  type HasAddress,
  type MaybeAccount,
  type MaybeEncodedAccount,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  getMarketStatusDecoder,
  getMarketStatusEncoder,
  type MarketStatus,
  type MarketStatusArgs,
} from "../types";

export const MARKET_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  219, 190, 213, 55, 0, 227, 198, 154,
]);

export function getMarketDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(MARKET_DISCRIMINATOR);
}

export type Market = {
  discriminator: ReadonlyUint8Array;
  marketId: ReadonlyUint8Array;
  source: number;
  outcomeCount: number;
  status: MarketStatus;
  winningOutcome: number;
  closeTs: bigint;
  reduceOnlyTs: bigint;
  createdTs: bigint;
  resolvedTs: bigint;
  settleDeadline: bigint;
  reserved: bigint;
  openInterest: bigint;
  openPositions: number;
  atRiskPositions: number;
  closingMark: Array<bigint>;
  closingPriceTs: bigint;
  closingFrozenAt: bigint;
  bump: number;
  sourceId: string;
  sideReserved: Array<bigint>;
  riskTier: number;
  insuranceDrawn: bigint;
  frozenBorrowIndex: bigint;
  resolvedBorrowIndex: bigint;
};

export type MarketArgs = {
  marketId: ReadonlyUint8Array;
  source: number;
  outcomeCount: number;
  status: MarketStatusArgs;
  winningOutcome: number;
  closeTs: number | bigint;
  reduceOnlyTs: number | bigint;
  createdTs: number | bigint;
  resolvedTs: number | bigint;
  settleDeadline: number | bigint;
  reserved: number | bigint;
  openInterest: number | bigint;
  openPositions: number;
  atRiskPositions: number;
  closingMark: Array<number | bigint>;
  closingPriceTs: number | bigint;
  closingFrozenAt: number | bigint;
  bump: number;
  sourceId: string;
  sideReserved: Array<number | bigint>;
  riskTier: number;
  insuranceDrawn: number | bigint;
  frozenBorrowIndex: number | bigint;
  resolvedBorrowIndex: number | bigint;
};

export function getMarketEncoder(): Encoder<MarketArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["marketId", fixEncoderSize(getBytesEncoder(), 32)],
      ["source", getU8Encoder()],
      ["outcomeCount", getU8Encoder()],
      ["status", getMarketStatusEncoder()],
      ["winningOutcome", getU8Encoder()],
      ["closeTs", getI64Encoder()],
      ["reduceOnlyTs", getI64Encoder()],
      ["createdTs", getI64Encoder()],
      ["resolvedTs", getI64Encoder()],
      ["settleDeadline", getI64Encoder()],
      ["reserved", getU64Encoder()],
      ["openInterest", getU64Encoder()],
      ["openPositions", getU32Encoder()],
      ["atRiskPositions", getU32Encoder()],
      ["closingMark", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["closingPriceTs", getI64Encoder()],
      ["closingFrozenAt", getI64Encoder()],
      ["bump", getU8Encoder()],
      ["sourceId", addEncoderSizePrefix(getUtf8Encoder(), getU32Encoder())],
      ["sideReserved", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["riskTier", getU8Encoder()],
      ["insuranceDrawn", getU64Encoder()],
      ["frozenBorrowIndex", getU128Encoder()],
      ["resolvedBorrowIndex", getU128Encoder()],
    ]),
    (value) => ({ ...value, discriminator: MARKET_DISCRIMINATOR }),
  );
}

export function getMarketDecoder(): Decoder<Market> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["marketId", fixDecoderSize(getBytesDecoder(), 32)],
    ["source", getU8Decoder()],
    ["outcomeCount", getU8Decoder()],
    ["status", getMarketStatusDecoder()],
    ["winningOutcome", getU8Decoder()],
    ["closeTs", getI64Decoder()],
    ["reduceOnlyTs", getI64Decoder()],
    ["createdTs", getI64Decoder()],
    ["resolvedTs", getI64Decoder()],
    ["settleDeadline", getI64Decoder()],
    ["reserved", getU64Decoder()],
    ["openInterest", getU64Decoder()],
    ["openPositions", getU32Decoder()],
    ["atRiskPositions", getU32Decoder()],
    ["closingMark", getArrayDecoder(getU64Decoder(), { size: 2 })],
    ["closingPriceTs", getI64Decoder()],
    ["closingFrozenAt", getI64Decoder()],
    ["bump", getU8Decoder()],
    ["sourceId", addDecoderSizePrefix(getUtf8Decoder(), getU32Decoder())],
    ["sideReserved", getArrayDecoder(getU64Decoder(), { size: 2 })],
    ["riskTier", getU8Decoder()],
    ["insuranceDrawn", getU64Decoder()],
    ["frozenBorrowIndex", getU128Decoder()],
    ["resolvedBorrowIndex", getU128Decoder()],
  ]);
}

export function getMarketCodec(): Codec<MarketArgs, Market> {
  return combineCodec(getMarketEncoder(), getMarketDecoder());
}

export function decodeMarket<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress>,
): Account<Market, TAddress>;
export function decodeMarket<TAddress extends string = string>(
  encodedAccount: MaybeEncodedAccount<TAddress>,
): MaybeAccount<Market, TAddress>;
export function decodeMarket<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress> | MaybeEncodedAccount<TAddress>,
): Account<Market, TAddress> | MaybeAccount<Market, TAddress> {
  return decodeAccount(
    encodedAccount as MaybeEncodedAccount<TAddress>,
    getMarketDecoder(),
  );
}

export async function fetchMarket<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<Account<Market, TAddress>> {
  const maybeAccount = await fetchMaybeMarket(rpc, address, config);
  assertAccountExists(maybeAccount);
  return maybeAccount;
}

export async function fetchMaybeMarket<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<MaybeAccount<Market, TAddress>> {
  const maybeAccount = await fetchEncodedAccount(
    "rpc" in rpc ? rpc.rpc : rpc,
    typeof address === "string" ? address : address.address,
    config,
  );
  return decodeMarket(maybeAccount);
}

export async function fetchAllMarket(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<Account<Market>[]> {
  const maybeAccounts = await fetchAllMaybeMarket(rpc, addresses, config);
  assertAccountsExist(maybeAccounts);
  return maybeAccounts;
}

export async function fetchAllMaybeMarket(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<MaybeAccount<Market>[]> {
  const maybeAccounts = await fetchEncodedAccounts(
    "rpc" in rpc ? rpc.rpc : rpc,
    addresses.map((a) => (typeof a === "string" ? a : a.address)),
    config,
  );
  return maybeAccounts.map((maybeAccount) => decodeMarket(maybeAccount));
}
