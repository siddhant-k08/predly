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
  getBooleanDecoder,
  getBooleanEncoder,
  getBytesDecoder,
  getBytesEncoder,
  getStructDecoder,
  getStructEncoder,
  getU16Decoder,
  getU16Encoder,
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
import {
  getMarginStepDecoder,
  getMarginStepEncoder,
  getRiskTierDecoder,
  getRiskTierEncoder,
  type MarginStep,
  type MarginStepArgs,
  type RiskTier,
  type RiskTierArgs,
} from "../types";

export const CONFIG_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  155, 12, 170, 224, 30, 250, 204, 130,
]);

export function getConfigDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(CONFIG_DISCRIMINATOR);
}

export type Config = {
  discriminator: ReadonlyUint8Array;
  admin: Address;
  operator: Address;
  priceSigner: Address;
  usdcMint: Address;
  treasury: Address;
  maxLeverageBps: number;
  entryMarginBps: number;
  marginSteps: Array<MarginStep>;
  oiMarginStartBps: number;
  oiMarginAddonBps: number;
  maintMarginBps: number;
  openFeeBps: number;
  profitFeeBps: number;
  protocolShareBps: number;
  holdingFeeBpsPerDay: number;
  marketCapBps: number;
  maxPriceAgeSecs: number;
  settleWindowSecs: number;
  closingWindowSecs: number;
  liqFloor: number;
  liqFloorEntryBps: number;
  liqTargetBps: number;
  liqPenaltyBps: number;
  liqMinRemainingBps: number;
  liqMinPartialValue: bigint;
  liqPartial: boolean;
  insuranceFeeBps: number;
  insurancePenaltyBps: number;
  minMargin: bigint;
  faucetDailyLimit: bigint;
  paused: boolean;
  bump: number;
  mintAuthorityBump: number;
  sideCapBps: number;
  minHoldSecs: number;
  minOpenPrice: number;
  maxOpenPrice: number;
  tiers: Array<RiskTier>;
};

export type ConfigArgs = {
  admin: Address | HasAddress;
  operator: Address | HasAddress;
  priceSigner: Address | HasAddress;
  usdcMint: Address | HasAddress;
  treasury: Address | HasAddress;
  maxLeverageBps: number;
  entryMarginBps: number;
  marginSteps: Array<MarginStepArgs>;
  oiMarginStartBps: number;
  oiMarginAddonBps: number;
  maintMarginBps: number;
  openFeeBps: number;
  profitFeeBps: number;
  protocolShareBps: number;
  holdingFeeBpsPerDay: number;
  marketCapBps: number;
  maxPriceAgeSecs: number;
  settleWindowSecs: number;
  closingWindowSecs: number;
  liqFloor: number;
  liqFloorEntryBps: number;
  liqTargetBps: number;
  liqPenaltyBps: number;
  liqMinRemainingBps: number;
  liqMinPartialValue: number | bigint;
  liqPartial: boolean;
  insuranceFeeBps: number;
  insurancePenaltyBps: number;
  minMargin: number | bigint;
  faucetDailyLimit: number | bigint;
  paused: boolean;
  bump: number;
  mintAuthorityBump: number;
  sideCapBps: number;
  minHoldSecs: number;
  minOpenPrice: number;
  maxOpenPrice: number;
  tiers: Array<RiskTierArgs>;
};

export function getConfigEncoder(): FixedSizeEncoder<ConfigArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["admin", getAddressEncoder()],
      ["operator", getAddressEncoder()],
      ["priceSigner", getAddressEncoder()],
      ["usdcMint", getAddressEncoder()],
      ["treasury", getAddressEncoder()],
      ["maxLeverageBps", getU32Encoder()],
      ["entryMarginBps", getU16Encoder()],
      ["marginSteps", getArrayEncoder(getMarginStepEncoder(), { size: 3 })],
      ["oiMarginStartBps", getU16Encoder()],
      ["oiMarginAddonBps", getU16Encoder()],
      ["maintMarginBps", getU16Encoder()],
      ["openFeeBps", getU16Encoder()],
      ["profitFeeBps", getU16Encoder()],
      ["protocolShareBps", getU16Encoder()],
      ["holdingFeeBpsPerDay", getU16Encoder()],
      ["marketCapBps", getU16Encoder()],
      ["maxPriceAgeSecs", getU16Encoder()],
      ["settleWindowSecs", getU32Encoder()],
      ["closingWindowSecs", getU32Encoder()],
      ["liqFloor", getU32Encoder()],
      ["liqFloorEntryBps", getU16Encoder()],
      ["liqTargetBps", getU16Encoder()],
      ["liqPenaltyBps", getU16Encoder()],
      ["liqMinRemainingBps", getU16Encoder()],
      ["liqMinPartialValue", getU64Encoder()],
      ["liqPartial", getBooleanEncoder()],
      ["insuranceFeeBps", getU16Encoder()],
      ["insurancePenaltyBps", getU16Encoder()],
      ["minMargin", getU64Encoder()],
      ["faucetDailyLimit", getU64Encoder()],
      ["paused", getBooleanEncoder()],
      ["bump", getU8Encoder()],
      ["mintAuthorityBump", getU8Encoder()],
      ["sideCapBps", getU16Encoder()],
      ["minHoldSecs", getU32Encoder()],
      ["minOpenPrice", getU32Encoder()],
      ["maxOpenPrice", getU32Encoder()],
      ["tiers", getArrayEncoder(getRiskTierEncoder(), { size: 3 })],
    ]),
    (value) => ({ ...value, discriminator: CONFIG_DISCRIMINATOR }),
  );
}

export function getConfigDecoder(): FixedSizeDecoder<Config> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["admin", getAddressDecoder()],
    ["operator", getAddressDecoder()],
    ["priceSigner", getAddressDecoder()],
    ["usdcMint", getAddressDecoder()],
    ["treasury", getAddressDecoder()],
    ["maxLeverageBps", getU32Decoder()],
    ["entryMarginBps", getU16Decoder()],
    ["marginSteps", getArrayDecoder(getMarginStepDecoder(), { size: 3 })],
    ["oiMarginStartBps", getU16Decoder()],
    ["oiMarginAddonBps", getU16Decoder()],
    ["maintMarginBps", getU16Decoder()],
    ["openFeeBps", getU16Decoder()],
    ["profitFeeBps", getU16Decoder()],
    ["protocolShareBps", getU16Decoder()],
    ["holdingFeeBpsPerDay", getU16Decoder()],
    ["marketCapBps", getU16Decoder()],
    ["maxPriceAgeSecs", getU16Decoder()],
    ["settleWindowSecs", getU32Decoder()],
    ["closingWindowSecs", getU32Decoder()],
    ["liqFloor", getU32Decoder()],
    ["liqFloorEntryBps", getU16Decoder()],
    ["liqTargetBps", getU16Decoder()],
    ["liqPenaltyBps", getU16Decoder()],
    ["liqMinRemainingBps", getU16Decoder()],
    ["liqMinPartialValue", getU64Decoder()],
    ["liqPartial", getBooleanDecoder()],
    ["insuranceFeeBps", getU16Decoder()],
    ["insurancePenaltyBps", getU16Decoder()],
    ["minMargin", getU64Decoder()],
    ["faucetDailyLimit", getU64Decoder()],
    ["paused", getBooleanDecoder()],
    ["bump", getU8Decoder()],
    ["mintAuthorityBump", getU8Decoder()],
    ["sideCapBps", getU16Decoder()],
    ["minHoldSecs", getU32Decoder()],
    ["minOpenPrice", getU32Decoder()],
    ["maxOpenPrice", getU32Decoder()],
    ["tiers", getArrayDecoder(getRiskTierDecoder(), { size: 3 })],
  ]);
}

export function getConfigCodec(): FixedSizeCodec<ConfigArgs, Config> {
  return combineCodec(getConfigEncoder(), getConfigDecoder());
}

export function decodeConfig<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress>,
): Account<Config, TAddress>;
export function decodeConfig<TAddress extends string = string>(
  encodedAccount: MaybeEncodedAccount<TAddress>,
): MaybeAccount<Config, TAddress>;
export function decodeConfig<TAddress extends string = string>(
  encodedAccount: EncodedAccount<TAddress> | MaybeEncodedAccount<TAddress>,
): Account<Config, TAddress> | MaybeAccount<Config, TAddress> {
  return decodeAccount(
    encodedAccount as MaybeEncodedAccount<TAddress>,
    getConfigDecoder(),
  );
}

export async function fetchConfig<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<Account<Config, TAddress>> {
  const maybeAccount = await fetchMaybeConfig(rpc, address, config);
  assertAccountExists(maybeAccount);
  return maybeAccount;
}

export async function fetchMaybeConfig<TAddress extends string = string>(
  rpc:
    | Parameters<typeof fetchEncodedAccount>[0]
    | ClientWithRpc<GetAccountInfoApi>,
  address: Address<TAddress> | HasAddress<TAddress>,
  config?: FetchAccountConfig,
): Promise<MaybeAccount<Config, TAddress>> {
  const maybeAccount = await fetchEncodedAccount(
    "rpc" in rpc ? rpc.rpc : rpc,
    typeof address === "string" ? address : address.address,
    config,
  );
  return decodeConfig(maybeAccount);
}

export async function fetchAllConfig(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<Account<Config>[]> {
  const maybeAccounts = await fetchAllMaybeConfig(rpc, addresses, config);
  assertAccountsExist(maybeAccounts);
  return maybeAccounts;
}

export async function fetchAllMaybeConfig(
  rpc:
    | Parameters<typeof fetchEncodedAccounts>[0]
    | ClientWithRpc<GetMultipleAccountsApi>,
  addresses: Array<Address | HasAddress>,
  config?: FetchAccountsConfig,
): Promise<MaybeAccount<Config>[]> {
  const maybeAccounts = await fetchEncodedAccounts(
    "rpc" in rpc ? rpc.rpc : rpc,
    addresses.map((a) => (typeof a === "string" ? a : a.address)),
    config,
  );
  return maybeAccounts.map((maybeAccount) => decodeConfig(maybeAccount));
}

export function getConfigSize(): number {
  return 408;
}
