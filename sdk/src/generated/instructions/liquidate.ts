import {
  combineCodec,
  fixDecoderSize,
  fixEncoderSize,
  getAddressEncoder,
  getBytesDecoder,
  getBytesEncoder,
  getProgramDerivedAddress,
  getStructDecoder,
  getStructEncoder,
  SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
  SolanaError,
  transformEncoder,
  type AccountMeta,
  type AccountSignerMeta,
  type Address,
  type FixedSizeCodec,
  type FixedSizeDecoder,
  type FixedSizeEncoder,
  type Instruction,
  type InstructionWithAccounts,
  type InstructionWithData,
  type ReadonlyAccount,
  type ReadonlyUint8Array,
  type WritableAccount,
  type WritableSignerAccount,
} from "@solana/kit";
import {
  getAccountMetaFactory,
  getAddressFromResolvedInstructionAccount,
  type InstructionAccountInput,
  type InstructionAccountInputAddress,
  type InstructionSignerInput,
  type ResolvedInstructionAccount,
  type ResolvedInstructionAccountMeta,
} from "@solana/program-client-core";
import { findConfigPda, findMarketRiskPda, findPoolPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const LIQUIDATE_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  223, 179, 226, 125, 48, 46, 39, 74,
]);

export function getLiquidateDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(LIQUIDATE_DISCRIMINATOR);
}

export type LiquidateInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountKeeper extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountPool extends string | AccountMeta<string> = string,
  TAccountMarket extends string | AccountMeta<string> = string,
  TAccountMarketRisk extends string | AccountMeta<string> = string,
  TAccountPosition extends string | AccountMeta<string> = string,
  TAccountOwner extends string | AccountMeta<string> = string,
  TAccountVault extends string | AccountMeta<string> = string,
  TAccountInsuranceVault extends string | AccountMeta<string> = string,
  TAccountUsdcMint extends string | AccountMeta<string> = string,
  TAccountOwnerUsdc extends string | AccountMeta<string> = string,
  TAccountRentPayer extends string | AccountMeta<string> = string,
  TAccountKeeperUsdc extends string | AccountMeta<string> = string,
  TAccountTokenProgram extends string | AccountMeta<string> =
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  TAccountAssociatedTokenProgram extends string | AccountMeta<string> =
    "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  TAccountSystemProgram extends string | AccountMeta<string> =
    "11111111111111111111111111111111",
  TRemainingAccounts extends readonly AccountMeta<string>[] = [],
> = Instruction<TProgram> &
  InstructionWithData<ReadonlyUint8Array> &
  InstructionWithAccounts<
    [
      TAccountKeeper extends string
        ? WritableSignerAccount<TAccountKeeper> &
            AccountSignerMeta<TAccountKeeper>
        : TAccountKeeper,
      TAccountConfig extends string
        ? ReadonlyAccount<TAccountConfig>
        : TAccountConfig,
      TAccountPool extends string
        ? WritableAccount<TAccountPool>
        : TAccountPool,
      TAccountMarket extends string
        ? WritableAccount<TAccountMarket>
        : TAccountMarket,
      TAccountMarketRisk extends string
        ? ReadonlyAccount<TAccountMarketRisk>
        : TAccountMarketRisk,
      TAccountPosition extends string
        ? WritableAccount<TAccountPosition>
        : TAccountPosition,
      TAccountOwner extends string
        ? ReadonlyAccount<TAccountOwner>
        : TAccountOwner,
      TAccountVault extends string
        ? WritableAccount<TAccountVault>
        : TAccountVault,
      TAccountInsuranceVault extends string
        ? WritableAccount<TAccountInsuranceVault>
        : TAccountInsuranceVault,
      TAccountUsdcMint extends string
        ? ReadonlyAccount<TAccountUsdcMint>
        : TAccountUsdcMint,
      TAccountOwnerUsdc extends string
        ? WritableAccount<TAccountOwnerUsdc>
        : TAccountOwnerUsdc,
      TAccountRentPayer extends string
        ? WritableAccount<TAccountRentPayer>
        : TAccountRentPayer,
      TAccountKeeperUsdc extends string
        ? WritableAccount<TAccountKeeperUsdc>
        : TAccountKeeperUsdc,
      TAccountTokenProgram extends string
        ? ReadonlyAccount<TAccountTokenProgram>
        : TAccountTokenProgram,
      TAccountAssociatedTokenProgram extends string
        ? ReadonlyAccount<TAccountAssociatedTokenProgram>
        : TAccountAssociatedTokenProgram,
      TAccountSystemProgram extends string
        ? ReadonlyAccount<TAccountSystemProgram>
        : TAccountSystemProgram,
      ...TRemainingAccounts,
    ]
  >;

export type LiquidateInstructionData = { discriminator: ReadonlyUint8Array };

export type LiquidateInstructionDataArgs = {};

export function getLiquidateInstructionDataEncoder(): FixedSizeEncoder<LiquidateInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([["discriminator", fixEncoderSize(getBytesEncoder(), 8)]]),
    (value) => ({ ...value, discriminator: LIQUIDATE_DISCRIMINATOR }),
  );
}

export function getLiquidateInstructionDataDecoder(): FixedSizeDecoder<LiquidateInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
  ]);
}

export function getLiquidateInstructionDataCodec(): FixedSizeCodec<
  LiquidateInstructionDataArgs,
  LiquidateInstructionData
> {
  return combineCodec(
    getLiquidateInstructionDataEncoder(),
    getLiquidateInstructionDataDecoder(),
  );
}

export type LiquidateAsyncInput<
  TAccountKeeper extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwner extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountRentPayer extends InstructionAccountInput = InstructionAccountInput,
  TAccountKeeperUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  keeper: TAccountKeeper;
  config?: TAccountConfig;
  pool?: TAccountPool;
  market: TAccountMarket;
  marketRisk?: TAccountMarketRisk;
  position: TAccountPosition;
  owner: TAccountOwner;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc?: TAccountOwnerUsdc;
  rentPayer: TAccountRentPayer;
  keeperUsdc?: TAccountKeeperUsdc;
  tokenProgram?: TAccountTokenProgram;
  associatedTokenProgram?: TAccountAssociatedTokenProgram;
  systemProgram?: TAccountSystemProgram;
};

export async function getLiquidateInstructionAsync<
  TAccountKeeper extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountOwner extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountRentPayer extends InstructionAccountInput,
  TAccountKeeperUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: LiquidateAsyncInput<
    TAccountKeeper,
    TAccountConfig,
    TAccountPool,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountPosition,
    TAccountOwner,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountRentPayer,
    TAccountKeeperUsdc,
    TAccountTokenProgram,
    TAccountAssociatedTokenProgram,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  LiquidateInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountKeeper,
      InstructionAccountInputAddress<TAccountKeeper>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarket,
      InstructionAccountInputAddress<TAccountMarket>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarketRisk,
      InstructionAccountInputAddress<TAccountMarketRisk>
    >,
    ResolvedInstructionAccountMeta<
      TAccountPosition,
      InstructionAccountInputAddress<TAccountPosition>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
    >,
    ResolvedInstructionAccountMeta<
      TAccountVault,
      InstructionAccountInputAddress<TAccountVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountInsuranceVault,
      InstructionAccountInputAddress<TAccountInsuranceVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUsdcMint,
      InstructionAccountInputAddress<TAccountUsdcMint>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwnerUsdc,
      InstructionAccountInputAddress<TAccountOwnerUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountRentPayer,
      InstructionAccountInputAddress<TAccountRentPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountKeeperUsdc,
      InstructionAccountInputAddress<TAccountKeeperUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountAssociatedTokenProgram,
      InstructionAccountInputAddress<TAccountAssociatedTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >
> {
  const programAddressInput = config?.programAddress ?? VAULT_PROGRAM_ADDRESS;
  const programAddress =
    typeof programAddressInput === "string"
      ? programAddressInput
      : programAddressInput.address;

  const getAccountMeta = getAccountMetaFactory(programAddress, "programId");

  const originalAccounts = {
    keeper: { value: input.keeper ?? null, isSigner: true, isWritable: true },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: false,
    },
    position: {
      value: input.position ?? null,
      isSigner: false,
      isWritable: true,
    },
    owner: { value: input.owner ?? null, isSigner: false, isWritable: false },
    vault: { value: input.vault ?? null, isSigner: false, isWritable: true },
    insuranceVault: {
      value: input.insuranceVault ?? null,
      isSigner: false,
      isWritable: true,
    },
    usdcMint: {
      value: input.usdcMint ?? null,
      isSigner: false,
      isWritable: false,
    },
    ownerUsdc: {
      value: input.ownerUsdc ?? null,
      isSigner: false,
      isWritable: true,
    },
    rentPayer: {
      value: input.rentPayer ?? null,
      isSigner: false,
      isWritable: true,
    },
    keeperUsdc: {
      value: input.keeperUsdc ?? null,
      isSigner: false,
      isWritable: true,
    },
    tokenProgram: {
      value: input.tokenProgram ?? null,
      isSigner: false,
      isWritable: false,
    },
    associatedTokenProgram: {
      value: input.associatedTokenProgram ?? null,
      isSigner: false,
      isWritable: false,
    },
    systemProgram: {
      value: input.systemProgram ?? null,
      isSigner: false,
      isWritable: false,
    },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  if (!accounts.config.value) {
    accounts.config.value = await findConfigPda({ programAddress });
  }
  if (!accounts.pool.value) {
    accounts.pool.value = await findPoolPda({ programAddress });
  }
  if (!accounts.marketRisk.value) {
    accounts.marketRisk.value = await findMarketRiskPda(
      {
        market: getAddressFromResolvedInstructionAccount(
          "market",
          accounts.market.value,
        ),
      },
      { programAddress },
    );
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }
  if (!accounts.ownerUsdc.value) {
    accounts.ownerUsdc.value = await getProgramDerivedAddress({
      programAddress:
        "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as Address<"ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL">,
      seeds: [
        getAddressEncoder().encode(
          getAddressFromResolvedInstructionAccount(
            "owner",
            accounts.owner.value,
          ),
        ),
        getAddressEncoder().encode(
          getAddressFromResolvedInstructionAccount(
            "tokenProgram",
            accounts.tokenProgram.value,
          ),
        ),
        getAddressEncoder().encode(
          getAddressFromResolvedInstructionAccount(
            "usdcMint",
            accounts.usdcMint.value,
          ),
        ),
      ],
    });
  }
  if (!accounts.associatedTokenProgram.value) {
    accounts.associatedTokenProgram.value =
      "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as Address<"ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL">;
  }
  if (!accounts.systemProgram.value) {
    accounts.systemProgram.value =
      "11111111111111111111111111111111" as Address<"11111111111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("keeper", accounts.keeper),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("position", accounts.position),
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("rentPayer", accounts.rentPayer),
      getAccountMeta("keeperUsdc", accounts.keeperUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("associatedTokenProgram", accounts.associatedTokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getLiquidateInstructionDataEncoder().encode({}),
    programAddress,
  } as LiquidateInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountKeeper,
      InstructionAccountInputAddress<TAccountKeeper>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarket,
      InstructionAccountInputAddress<TAccountMarket>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarketRisk,
      InstructionAccountInputAddress<TAccountMarketRisk>
    >,
    ResolvedInstructionAccountMeta<
      TAccountPosition,
      InstructionAccountInputAddress<TAccountPosition>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
    >,
    ResolvedInstructionAccountMeta<
      TAccountVault,
      InstructionAccountInputAddress<TAccountVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountInsuranceVault,
      InstructionAccountInputAddress<TAccountInsuranceVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUsdcMint,
      InstructionAccountInputAddress<TAccountUsdcMint>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwnerUsdc,
      InstructionAccountInputAddress<TAccountOwnerUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountRentPayer,
      InstructionAccountInputAddress<TAccountRentPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountKeeperUsdc,
      InstructionAccountInputAddress<TAccountKeeperUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountAssociatedTokenProgram,
      InstructionAccountInputAddress<TAccountAssociatedTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type LiquidateInput<
  TAccountKeeper extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwner extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountRentPayer extends InstructionAccountInput = InstructionAccountInput,
  TAccountKeeperUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  keeper: TAccountKeeper;
  config: TAccountConfig;
  pool: TAccountPool;
  market: TAccountMarket;
  marketRisk: TAccountMarketRisk;
  position: TAccountPosition;
  owner: TAccountOwner;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  rentPayer: TAccountRentPayer;
  keeperUsdc?: TAccountKeeperUsdc;
  tokenProgram?: TAccountTokenProgram;
  associatedTokenProgram?: TAccountAssociatedTokenProgram;
  systemProgram?: TAccountSystemProgram;
};

export function getLiquidateInstruction<
  TAccountKeeper extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountOwner extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountRentPayer extends InstructionAccountInput,
  TAccountKeeperUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: LiquidateInput<
    TAccountKeeper,
    TAccountConfig,
    TAccountPool,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountPosition,
    TAccountOwner,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountRentPayer,
    TAccountKeeperUsdc,
    TAccountTokenProgram,
    TAccountAssociatedTokenProgram,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): LiquidateInstruction<
  TProgramAddress,
  ResolvedInstructionAccountMeta<
    TAccountKeeper,
    InstructionAccountInputAddress<TAccountKeeper>
  >,
  ResolvedInstructionAccountMeta<
    TAccountConfig,
    InstructionAccountInputAddress<TAccountConfig>
  >,
  ResolvedInstructionAccountMeta<
    TAccountPool,
    InstructionAccountInputAddress<TAccountPool>
  >,
  ResolvedInstructionAccountMeta<
    TAccountMarket,
    InstructionAccountInputAddress<TAccountMarket>
  >,
  ResolvedInstructionAccountMeta<
    TAccountMarketRisk,
    InstructionAccountInputAddress<TAccountMarketRisk>
  >,
  ResolvedInstructionAccountMeta<
    TAccountPosition,
    InstructionAccountInputAddress<TAccountPosition>
  >,
  ResolvedInstructionAccountMeta<
    TAccountOwner,
    InstructionAccountInputAddress<TAccountOwner>
  >,
  ResolvedInstructionAccountMeta<
    TAccountVault,
    InstructionAccountInputAddress<TAccountVault>
  >,
  ResolvedInstructionAccountMeta<
    TAccountInsuranceVault,
    InstructionAccountInputAddress<TAccountInsuranceVault>
  >,
  ResolvedInstructionAccountMeta<
    TAccountUsdcMint,
    InstructionAccountInputAddress<TAccountUsdcMint>
  >,
  ResolvedInstructionAccountMeta<
    TAccountOwnerUsdc,
    InstructionAccountInputAddress<TAccountOwnerUsdc>
  >,
  ResolvedInstructionAccountMeta<
    TAccountRentPayer,
    InstructionAccountInputAddress<TAccountRentPayer>
  >,
  ResolvedInstructionAccountMeta<
    TAccountKeeperUsdc,
    InstructionAccountInputAddress<TAccountKeeperUsdc>
  >,
  ResolvedInstructionAccountMeta<
    TAccountTokenProgram,
    InstructionAccountInputAddress<TAccountTokenProgram>
  >,
  ResolvedInstructionAccountMeta<
    TAccountAssociatedTokenProgram,
    InstructionAccountInputAddress<TAccountAssociatedTokenProgram>
  >,
  ResolvedInstructionAccountMeta<
    TAccountSystemProgram,
    InstructionAccountInputAddress<TAccountSystemProgram>
  >
> {
  const programAddressInput = config?.programAddress ?? VAULT_PROGRAM_ADDRESS;
  const programAddress =
    typeof programAddressInput === "string"
      ? programAddressInput
      : programAddressInput.address;

  const getAccountMeta = getAccountMetaFactory(programAddress, "programId");

  const originalAccounts = {
    keeper: { value: input.keeper ?? null, isSigner: true, isWritable: true },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: false,
    },
    position: {
      value: input.position ?? null,
      isSigner: false,
      isWritable: true,
    },
    owner: { value: input.owner ?? null, isSigner: false, isWritable: false },
    vault: { value: input.vault ?? null, isSigner: false, isWritable: true },
    insuranceVault: {
      value: input.insuranceVault ?? null,
      isSigner: false,
      isWritable: true,
    },
    usdcMint: {
      value: input.usdcMint ?? null,
      isSigner: false,
      isWritable: false,
    },
    ownerUsdc: {
      value: input.ownerUsdc ?? null,
      isSigner: false,
      isWritable: true,
    },
    rentPayer: {
      value: input.rentPayer ?? null,
      isSigner: false,
      isWritable: true,
    },
    keeperUsdc: {
      value: input.keeperUsdc ?? null,
      isSigner: false,
      isWritable: true,
    },
    tokenProgram: {
      value: input.tokenProgram ?? null,
      isSigner: false,
      isWritable: false,
    },
    associatedTokenProgram: {
      value: input.associatedTokenProgram ?? null,
      isSigner: false,
      isWritable: false,
    },
    systemProgram: {
      value: input.systemProgram ?? null,
      isSigner: false,
      isWritable: false,
    },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }
  if (!accounts.associatedTokenProgram.value) {
    accounts.associatedTokenProgram.value =
      "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as Address<"ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL">;
  }
  if (!accounts.systemProgram.value) {
    accounts.systemProgram.value =
      "11111111111111111111111111111111" as Address<"11111111111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("keeper", accounts.keeper),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("position", accounts.position),
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("rentPayer", accounts.rentPayer),
      getAccountMeta("keeperUsdc", accounts.keeperUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("associatedTokenProgram", accounts.associatedTokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getLiquidateInstructionDataEncoder().encode({}),
    programAddress,
  } as LiquidateInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountKeeper,
      InstructionAccountInputAddress<TAccountKeeper>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarket,
      InstructionAccountInputAddress<TAccountMarket>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarketRisk,
      InstructionAccountInputAddress<TAccountMarketRisk>
    >,
    ResolvedInstructionAccountMeta<
      TAccountPosition,
      InstructionAccountInputAddress<TAccountPosition>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
    >,
    ResolvedInstructionAccountMeta<
      TAccountVault,
      InstructionAccountInputAddress<TAccountVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountInsuranceVault,
      InstructionAccountInputAddress<TAccountInsuranceVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUsdcMint,
      InstructionAccountInputAddress<TAccountUsdcMint>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwnerUsdc,
      InstructionAccountInputAddress<TAccountOwnerUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountRentPayer,
      InstructionAccountInputAddress<TAccountRentPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountKeeperUsdc,
      InstructionAccountInputAddress<TAccountKeeperUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountAssociatedTokenProgram,
      InstructionAccountInputAddress<TAccountAssociatedTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type ParsedLiquidateInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    keeper: TAccountMetas[0];
    config: TAccountMetas[1];
    pool: TAccountMetas[2];
    market: TAccountMetas[3];
    marketRisk: TAccountMetas[4];
    position: TAccountMetas[5];
    owner: TAccountMetas[6];
    vault: TAccountMetas[7];
    insuranceVault: TAccountMetas[8];
    usdcMint: TAccountMetas[9];
    ownerUsdc: TAccountMetas[10];
    rentPayer: TAccountMetas[11];
    keeperUsdc?: TAccountMetas[12] | undefined;
    tokenProgram: TAccountMetas[13];
    associatedTokenProgram: TAccountMetas[14];
    systemProgram: TAccountMetas[15];
  };
  data: LiquidateInstructionData;
};

export function parseLiquidateInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedLiquidateInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 16) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 16,
      },
    );
  }
  let accountIndex = 0;
  const getNextAccount = () => {
    const accountMeta = (instruction.accounts as TAccountMetas)[accountIndex]!;
    accountIndex += 1;
    return accountMeta;
  };
  const getNextOptionalAccount = () => {
    const accountMeta = getNextAccount();
    return accountMeta.address === VAULT_PROGRAM_ADDRESS
      ? undefined
      : accountMeta;
  };
  return {
    programAddress: instruction.programAddress,
    accounts: {
      keeper: getNextAccount(),
      config: getNextAccount(),
      pool: getNextAccount(),
      market: getNextAccount(),
      marketRisk: getNextAccount(),
      position: getNextAccount(),
      owner: getNextAccount(),
      vault: getNextAccount(),
      insuranceVault: getNextAccount(),
      usdcMint: getNextAccount(),
      ownerUsdc: getNextAccount(),
      rentPayer: getNextAccount(),
      keeperUsdc: getNextOptionalAccount(),
      tokenProgram: getNextAccount(),
      associatedTokenProgram: getNextAccount(),
      systemProgram: getNextAccount(),
    },
    data: getLiquidateInstructionDataDecoder().decode(instruction.data),
  };
}
