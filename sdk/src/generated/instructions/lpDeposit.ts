import {
  combineCodec,
  fixDecoderSize,
  fixEncoderSize,
  getAddressEncoder,
  getBytesDecoder,
  getBytesEncoder,
  getI64Decoder,
  getI64Encoder,
  getProgramDerivedAddress,
  getStructDecoder,
  getStructEncoder,
  getU64Decoder,
  getU64Encoder,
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
  type ReadonlySignerAccount,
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
import { findConfigPda, findPoolPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const LP_DEPOSIT_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  27, 77, 210, 69, 12, 43, 148, 16,
]);

export function getLpDepositDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(LP_DEPOSIT_DISCRIMINATOR);
}

export type LpDepositInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountPayer extends string | AccountMeta<string> = string,
  TAccountOwner extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountPool extends string | AccountMeta<string> = string,
  TAccountVault extends string | AccountMeta<string> = string,
  TAccountLpMint extends string | AccountMeta<string> = string,
  TAccountUsdcMint extends string | AccountMeta<string> = string,
  TAccountOwnerUsdc extends string | AccountMeta<string> = string,
  TAccountOwnerLp extends string | AccountMeta<string> = string,
  TAccountTokenProgram extends string | AccountMeta<string> =
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  TAccountAssociatedTokenProgram extends string | AccountMeta<string> =
    "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  TAccountSystemProgram extends string | AccountMeta<string> =
    "11111111111111111111111111111111",
  TAccountInstructions extends string | AccountMeta<string> =
    "Sysvar1nstructions1111111111111111111111111",
  TRemainingAccounts extends readonly AccountMeta<string>[] = [],
> = Instruction<TProgram> &
  InstructionWithData<ReadonlyUint8Array> &
  InstructionWithAccounts<
    [
      TAccountPayer extends string
        ? WritableSignerAccount<TAccountPayer> &
            AccountSignerMeta<TAccountPayer>
        : TAccountPayer,
      TAccountOwner extends string
        ? ReadonlySignerAccount<TAccountOwner> &
            AccountSignerMeta<TAccountOwner>
        : TAccountOwner,
      TAccountConfig extends string
        ? ReadonlyAccount<TAccountConfig>
        : TAccountConfig,
      TAccountPool extends string
        ? WritableAccount<TAccountPool>
        : TAccountPool,
      TAccountVault extends string
        ? WritableAccount<TAccountVault>
        : TAccountVault,
      TAccountLpMint extends string
        ? WritableAccount<TAccountLpMint>
        : TAccountLpMint,
      TAccountUsdcMint extends string
        ? ReadonlyAccount<TAccountUsdcMint>
        : TAccountUsdcMint,
      TAccountOwnerUsdc extends string
        ? WritableAccount<TAccountOwnerUsdc>
        : TAccountOwnerUsdc,
      TAccountOwnerLp extends string
        ? WritableAccount<TAccountOwnerLp>
        : TAccountOwnerLp,
      TAccountTokenProgram extends string
        ? ReadonlyAccount<TAccountTokenProgram>
        : TAccountTokenProgram,
      TAccountAssociatedTokenProgram extends string
        ? ReadonlyAccount<TAccountAssociatedTokenProgram>
        : TAccountAssociatedTokenProgram,
      TAccountSystemProgram extends string
        ? ReadonlyAccount<TAccountSystemProgram>
        : TAccountSystemProgram,
      TAccountInstructions extends string
        ? ReadonlyAccount<TAccountInstructions>
        : TAccountInstructions,
      ...TRemainingAccounts,
    ]
  >;

export type LpDepositInstructionData = {
  discriminator: ReadonlyUint8Array;
  amount: bigint;
  minShares: bigint;
  sharePrice: bigint;
  priceTs: bigint;
  expiry: bigint;
};

export type LpDepositInstructionDataArgs = {
  amount: number | bigint;
  minShares: number | bigint;
  sharePrice: number | bigint;
  priceTs: number | bigint;
  expiry: number | bigint;
};

export function getLpDepositInstructionDataEncoder(): FixedSizeEncoder<LpDepositInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["amount", getU64Encoder()],
      ["minShares", getU64Encoder()],
      ["sharePrice", getU64Encoder()],
      ["priceTs", getI64Encoder()],
      ["expiry", getI64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: LP_DEPOSIT_DISCRIMINATOR }),
  );
}

export function getLpDepositInstructionDataDecoder(): FixedSizeDecoder<LpDepositInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["amount", getU64Decoder()],
    ["minShares", getU64Decoder()],
    ["sharePrice", getU64Decoder()],
    ["priceTs", getI64Decoder()],
    ["expiry", getI64Decoder()],
  ]);
}

export function getLpDepositInstructionDataCodec(): FixedSizeCodec<
  LpDepositInstructionDataArgs,
  LpDepositInstructionData
> {
  return combineCodec(
    getLpDepositInstructionDataEncoder(),
    getLpDepositInstructionDataDecoder(),
  );
}

export type LpDepositAsyncInput<
  TAccountPayer extends InstructionSignerInput = InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  payer: TAccountPayer;
  owner: TAccountOwner;
  config?: TAccountConfig;
  pool?: TAccountPool;
  vault: TAccountVault;
  lpMint: TAccountLpMint;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  ownerLp?: TAccountOwnerLp;
  tokenProgram?: TAccountTokenProgram;
  associatedTokenProgram?: TAccountAssociatedTokenProgram;
  systemProgram?: TAccountSystemProgram;
  instructions?: TAccountInstructions;
  amount: LpDepositInstructionDataArgs["amount"];
  minShares: LpDepositInstructionDataArgs["minShares"];
  sharePrice: LpDepositInstructionDataArgs["sharePrice"];
  priceTs: LpDepositInstructionDataArgs["priceTs"];
  expiry: LpDepositInstructionDataArgs["expiry"];
};

export async function getLpDepositInstructionAsync<
  TAccountPayer extends InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: LpDepositAsyncInput<
    TAccountPayer,
    TAccountOwner,
    TAccountConfig,
    TAccountPool,
    TAccountVault,
    TAccountLpMint,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountOwnerLp,
    TAccountTokenProgram,
    TAccountAssociatedTokenProgram,
    TAccountSystemProgram,
    TAccountInstructions
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  LpDepositInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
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
      TAccountVault,
      InstructionAccountInputAddress<TAccountVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountLpMint,
      InstructionAccountInputAddress<TAccountLpMint>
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
      TAccountOwnerLp,
      InstructionAccountInputAddress<TAccountOwnerLp>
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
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
    payer: { value: input.payer ?? null, isSigner: true, isWritable: true },
    owner: { value: input.owner ?? null, isSigner: true, isWritable: false },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    vault: { value: input.vault ?? null, isSigner: false, isWritable: true },
    lpMint: { value: input.lpMint ?? null, isSigner: false, isWritable: true },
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
    ownerLp: {
      value: input.ownerLp ?? null,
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
    instructions: {
      value: input.instructions ?? null,
      isSigner: false,
      isWritable: false,
    },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  const args = { ...input };

  if (!accounts.config.value) {
    accounts.config.value = await findConfigPda({ programAddress });
  }
  if (!accounts.pool.value) {
    accounts.pool.value = await findPoolPda({ programAddress });
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }
  if (!accounts.ownerLp.value) {
    accounts.ownerLp.value = await getProgramDerivedAddress({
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
            "lpMint",
            accounts.lpMint.value,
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
  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("payer", accounts.payer),
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("lpMint", accounts.lpMint),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("ownerLp", accounts.ownerLp),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("associatedTokenProgram", accounts.associatedTokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
      getAccountMeta("instructions", accounts.instructions),
    ],
    data: getLpDepositInstructionDataEncoder().encode(
      args as LpDepositInstructionDataArgs,
    ),
    programAddress,
  } as LpDepositInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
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
      TAccountVault,
      InstructionAccountInputAddress<TAccountVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountLpMint,
      InstructionAccountInputAddress<TAccountLpMint>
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
      TAccountOwnerLp,
      InstructionAccountInputAddress<TAccountOwnerLp>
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
    >
  >);
}

export type LpDepositInput<
  TAccountPayer extends InstructionSignerInput = InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  payer: TAccountPayer;
  owner: TAccountOwner;
  config: TAccountConfig;
  pool: TAccountPool;
  vault: TAccountVault;
  lpMint: TAccountLpMint;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  ownerLp: TAccountOwnerLp;
  tokenProgram?: TAccountTokenProgram;
  associatedTokenProgram?: TAccountAssociatedTokenProgram;
  systemProgram?: TAccountSystemProgram;
  instructions?: TAccountInstructions;
  amount: LpDepositInstructionDataArgs["amount"];
  minShares: LpDepositInstructionDataArgs["minShares"];
  sharePrice: LpDepositInstructionDataArgs["sharePrice"];
  priceTs: LpDepositInstructionDataArgs["priceTs"];
  expiry: LpDepositInstructionDataArgs["expiry"];
};

export function getLpDepositInstruction<
  TAccountPayer extends InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: LpDepositInput<
    TAccountPayer,
    TAccountOwner,
    TAccountConfig,
    TAccountPool,
    TAccountVault,
    TAccountLpMint,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountOwnerLp,
    TAccountTokenProgram,
    TAccountAssociatedTokenProgram,
    TAccountSystemProgram,
    TAccountInstructions
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): LpDepositInstruction<
  TProgramAddress,
  ResolvedInstructionAccountMeta<
    TAccountPayer,
    InstructionAccountInputAddress<TAccountPayer>
  >,
  ResolvedInstructionAccountMeta<
    TAccountOwner,
    InstructionAccountInputAddress<TAccountOwner>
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
    TAccountVault,
    InstructionAccountInputAddress<TAccountVault>
  >,
  ResolvedInstructionAccountMeta<
    TAccountLpMint,
    InstructionAccountInputAddress<TAccountLpMint>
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
    TAccountOwnerLp,
    InstructionAccountInputAddress<TAccountOwnerLp>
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
  >,
  ResolvedInstructionAccountMeta<
    TAccountInstructions,
    InstructionAccountInputAddress<TAccountInstructions>
  >
> {
  const programAddressInput = config?.programAddress ?? VAULT_PROGRAM_ADDRESS;
  const programAddress =
    typeof programAddressInput === "string"
      ? programAddressInput
      : programAddressInput.address;

  const getAccountMeta = getAccountMetaFactory(programAddress, "programId");

  const originalAccounts = {
    payer: { value: input.payer ?? null, isSigner: true, isWritable: true },
    owner: { value: input.owner ?? null, isSigner: true, isWritable: false },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    vault: { value: input.vault ?? null, isSigner: false, isWritable: true },
    lpMint: { value: input.lpMint ?? null, isSigner: false, isWritable: true },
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
    ownerLp: {
      value: input.ownerLp ?? null,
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
    instructions: {
      value: input.instructions ?? null,
      isSigner: false,
      isWritable: false,
    },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  const args = { ...input };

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
  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("payer", accounts.payer),
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("lpMint", accounts.lpMint),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("ownerLp", accounts.ownerLp),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("associatedTokenProgram", accounts.associatedTokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
      getAccountMeta("instructions", accounts.instructions),
    ],
    data: getLpDepositInstructionDataEncoder().encode(
      args as LpDepositInstructionDataArgs,
    ),
    programAddress,
  } as LpDepositInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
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
      TAccountVault,
      InstructionAccountInputAddress<TAccountVault>
    >,
    ResolvedInstructionAccountMeta<
      TAccountLpMint,
      InstructionAccountInputAddress<TAccountLpMint>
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
      TAccountOwnerLp,
      InstructionAccountInputAddress<TAccountOwnerLp>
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
    >
  >);
}

export type ParsedLpDepositInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    payer: TAccountMetas[0];
    owner: TAccountMetas[1];
    config: TAccountMetas[2];
    pool: TAccountMetas[3];
    vault: TAccountMetas[4];
    lpMint: TAccountMetas[5];
    usdcMint: TAccountMetas[6];
    ownerUsdc: TAccountMetas[7];
    ownerLp: TAccountMetas[8];
    tokenProgram: TAccountMetas[9];
    associatedTokenProgram: TAccountMetas[10];
    systemProgram: TAccountMetas[11];
    instructions: TAccountMetas[12];
  };
  data: LpDepositInstructionData;
};

export function parseLpDepositInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedLpDepositInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 13) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 13,
      },
    );
  }
  let accountIndex = 0;
  const getNextAccount = () => {
    const accountMeta = (instruction.accounts as TAccountMetas)[accountIndex]!;
    accountIndex += 1;
    return accountMeta;
  };
  return {
    programAddress: instruction.programAddress,
    accounts: {
      payer: getNextAccount(),
      owner: getNextAccount(),
      config: getNextAccount(),
      pool: getNextAccount(),
      vault: getNextAccount(),
      lpMint: getNextAccount(),
      usdcMint: getNextAccount(),
      ownerUsdc: getNextAccount(),
      ownerLp: getNextAccount(),
      tokenProgram: getNextAccount(),
      associatedTokenProgram: getNextAccount(),
      systemProgram: getNextAccount(),
      instructions: getNextAccount(),
    },
    data: getLpDepositInstructionDataDecoder().decode(instruction.data),
  };
}
