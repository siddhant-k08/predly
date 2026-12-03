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
  getArrayDecoder,
  getArrayEncoder,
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
import {
  getSourcePhaseDecoder,
  getSourcePhaseEncoder,
  type SourcePhase,
  type SourcePhaseArgs,
} from "../types";

export const MARKET_RISK_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  239, 210, 123, 246, 232, 219, 139, 238,
]);

export function getMarketRiskDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(MARKET_RISK_DISCRIMINATOR);
}

export type MarketRisk = {
  discriminator: ReadonlyUint8Array;
  market: Address;
  mark: Array<bigint>;
  index: Array<bigint>;
  priceTs: bigint;
  phase: SourcePhase;
  pushedTs: bigint;
  bump: number;
};

export type MarketRiskArgs = {
  market: Address | HasAddress;
  mark: Array<number | bigint>;
  index: Array<number | bigint>;
  priceTs: number | bigint;
  phase: SourcePhaseArgs;
  pushedTs: number | bigint;
  bump: number;
};

export function getMarketRiskEncoder(): FixedSizeEncoder<MarketRiskArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["market", getAddressEncoder()],
      ["mark", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["index", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["priceTs", getI64Encoder()],
      ["phase", getSourcePhaseEncoder()],
      ["pushedTs", getI64Encoder()],
      ["bump", getU8Encoder()],
    ]),
    (value) => ({ ...value, discriminator: MARKET_RISK_DISCRIMINATOR }),
  );
}

export function getMarketRiskDecoder(): FixedSizeDecoder<MarketRisk> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["market", getAddressDecoder()],
    ["mark", getArrayDecoder(getU64Decoder(), { size: 2 })],
    ["index", getArrayDecoder(getU64Decoder(), { size: 2 })],
    ["priceTs", getI64Decoder()],
    ["phase", getSourcePhaseDecoder()],
    ["pushedTs", getI64Decoder()],
    ["bump", getU8Decoder()],
  ]);
}

export function getMarketRiskCodec(): FixedSizeCodec<
  MarketRiskArgs,
  MarketRisk
> {
  return combineCodec(getMarketRiskEncoder(), getMarketRiskDecoder());
}

export function decodeMarketRisk<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress>,
): Account<MarketRisk, TAddress>;
export function decodeMarketRisk<TAddress extends string = string>(
  encodedAccount: MaybeEncodedAccount<TAddress>,
): MaybeAccount<MarketRisk, TAddress>;
export function decodeMarketRisk<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress> | MaybeEncodedAccount<TAddress>,
): Account<MarketRisk, TAddress> | MaybeAccount<MarketRisk, TAddress> {
  return decodeAccount(
    encodedAccount as MaybeEncodedAccount<TAddress>,
    getMarketRiskDecoder(),
  );
}

export async function fetchMarketRisk<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<Account<MarketRisk, TAddress>> {
  const maybeAccount = await fetchMaybeMarketRisk(rpc, address, config);
  assertAccountExists(maybeAccount);
  return maybeAccount;
}

export async function fetchMaybeMarketRisk<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<MaybeAccount<MarketRisk, TAddress>> {
  const maybeAccount = await fetchEncodedAccount(
    "rpc" in rpc ? rpc.rpc : rpc,
    typeof address === "string" ? address : address.address,
    config,
  );
  return decodeMarketRisk(maybeAccount);
}

export async function fetchAllMarketRisk(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<Account<MarketRisk>[]> {
  const maybeAccounts = await fetchAllMaybeMarketRisk(rpc, addresses, config);
  assertAccountsExist(maybeAccounts);
  return maybeAccounts;
}

export async function fetchAllMaybeMarketRisk(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<MaybeAccount<MarketRisk>[]> {
  const maybeAccounts = await fetchEncodedAccounts(
    "rpc" in rpc ? rpc.rpc : rpc,
    addresses.map((a) => (typeof a === "string" ? a : a.address)),
    config,
  );
  return maybeAccounts.map((maybeAccount) => decodeMarketRisk(maybeAccount));
}

export function getMarketRiskSize(): number {
  return 90;
}
