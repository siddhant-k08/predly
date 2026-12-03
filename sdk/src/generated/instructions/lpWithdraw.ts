import {
  combineCodec,
  fixDecoderSize,
  fixEncoderSize,
  getBytesDecoder,
  getBytesEncoder,
  getI64Decoder,
  getI64Encoder,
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
} from "@solana/kit";
import {
  getAccountMetaFactory,
  type InstructionAccountInput,
  type InstructionAccountInputAddress,
  type InstructionSignerInput,
  type ResolvedInstructionAccount,
  type ResolvedInstructionAccountMeta,
} from "@solana/program-client-core";
import { findConfigPda, findPoolPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const LP_WITHDRAW_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  205, 206, 130, 170, 173, 51, 11, 169,
]);

export function getLpWithdrawDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(LP_WITHDRAW_DISCRIMINATOR);
}

export type LpWithdrawInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOwner extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountPool extends string | AccountMeta<string> = string,
  TAccountVault extends string | AccountMeta<string> = string,
  TAccountLpMint extends string | AccountMeta<string> = string,
  TAccountUsdcMint extends string | AccountMeta<string> = string,
  TAccountOwnerLp extends string | AccountMeta<string> = string,
  TAccountOwnerUsdc extends string | AccountMeta<string> = string,
  TAccountTokenProgram extends string | AccountMeta<string> =
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  TAccountInstructions extends string | AccountMeta<string> =
    "Sysvar1nstructions1111111111111111111111111",
  TRemainingAccounts extends readonly AccountMeta<string>[] = [],
> = Instruction<TProgram> &
  InstructionWithData<ReadonlyUint8Array> &
  InstructionWithAccounts<
    [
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
      TAccountOwnerLp extends string
        ? WritableAccount<TAccountOwnerLp>
        : TAccountOwnerLp,
      TAccountOwnerUsdc extends string
        ? WritableAccount<TAccountOwnerUsdc>
        : TAccountOwnerUsdc,
      TAccountTokenProgram extends string
        ? ReadonlyAccount<TAccountTokenProgram>
        : TAccountTokenProgram,
      TAccountInstructions extends string
        ? ReadonlyAccount<TAccountInstructions>
        : TAccountInstructions,
      ...TRemainingAccounts,
    ]
  >;

export type LpWithdrawInstructionData = {
  discriminator: ReadonlyUint8Array;
  shares: bigint;
  minUsdc: bigint;
  sharePrice: bigint;
  priceTs: bigint;
  expiry: bigint;
};

export type LpWithdrawInstructionDataArgs = {
  shares: number | bigint;
  minUsdc: number | bigint;
  sharePrice: number | bigint;
  priceTs: number | bigint;
  expiry: number | bigint;
};

export function getLpWithdrawInstructionDataEncoder(): FixedSizeEncoder<LpWithdrawInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["shares", getU64Encoder()],
      ["minUsdc", getU64Encoder()],
      ["sharePrice", getU64Encoder()],
      ["priceTs", getI64Encoder()],
      ["expiry", getI64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: LP_WITHDRAW_DISCRIMINATOR }),
  );
}

export function getLpWithdrawInstructionDataDecoder(): FixedSizeDecoder<LpWithdrawInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["shares", getU64Decoder()],
    ["minUsdc", getU64Decoder()],
    ["sharePrice", getU64Decoder()],
    ["priceTs", getI64Decoder()],
    ["expiry", getI64Decoder()],
  ]);
}

export function getLpWithdrawInstructionDataCodec(): FixedSizeCodec<
  LpWithdrawInstructionDataArgs,
  LpWithdrawInstructionData
> {
  return combineCodec(
    getLpWithdrawInstructionDataEncoder(),
    getLpWithdrawInstructionDataDecoder(),
  );
}

export type LpWithdrawAsyncInput<
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  owner: TAccountOwner;
  config?: TAccountConfig;
  pool?: TAccountPool;
  vault: TAccountVault;
  lpMint: TAccountLpMint;
  usdcMint: TAccountUsdcMint;
  ownerLp: TAccountOwnerLp;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  instructions?: TAccountInstructions;
  shares: LpWithdrawInstructionDataArgs["shares"];
  minUsdc: LpWithdrawInstructionDataArgs["minUsdc"];
  sharePrice: LpWithdrawInstructionDataArgs["sharePrice"];
  priceTs: LpWithdrawInstructionDataArgs["priceTs"];
  expiry: LpWithdrawInstructionDataArgs["expiry"];
};

export async function getLpWithdrawInstructionAsync<
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: LpWithdrawAsyncInput<
    TAccountOwner,
    TAccountConfig,
    TAccountPool,
    TAccountVault,
    TAccountLpMint,
    TAccountUsdcMint,
    TAccountOwnerLp,
    TAccountOwnerUsdc,
    TAccountTokenProgram,
    TAccountInstructions
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  LpWithdrawInstruction<
    TProgramAddress,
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
      TAccountOwnerLp,
      InstructionAccountInputAddress<TAccountOwnerLp>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwnerUsdc,
      InstructionAccountInputAddress<TAccountOwnerUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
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
    ownerLp: {
      value: input.ownerLp ?? null,
      isSigner: false,
      isWritable: true,
    },
    ownerUsdc: {
      value: input.ownerUsdc ?? null,
      isSigner: false,
      isWritable: true,
    },
    tokenProgram: {
      value: input.tokenProgram ?? null,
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
  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("lpMint", accounts.lpMint),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerLp", accounts.ownerLp),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("instructions", accounts.instructions),
    ],
    data: getLpWithdrawInstructionDataEncoder().encode(
      args as LpWithdrawInstructionDataArgs,
    ),
    programAddress,
  } as LpWithdrawInstruction<
    TProgramAddress,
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
      TAccountOwnerLp,
      InstructionAccountInputAddress<TAccountOwnerLp>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwnerUsdc,
      InstructionAccountInputAddress<TAccountOwnerUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
    >
  >);
}

export type LpWithdrawInput<
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  owner: TAccountOwner;
  config: TAccountConfig;
  pool: TAccountPool;
  vault: TAccountVault;
  lpMint: TAccountLpMint;
  usdcMint: TAccountUsdcMint;
  ownerLp: TAccountOwnerLp;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  instructions?: TAccountInstructions;
  shares: LpWithdrawInstructionDataArgs["shares"];
  minUsdc: LpWithdrawInstructionDataArgs["minUsdc"];
  sharePrice: LpWithdrawInstructionDataArgs["sharePrice"];
  priceTs: LpWithdrawInstructionDataArgs["priceTs"];
  expiry: LpWithdrawInstructionDataArgs["expiry"];
};

export function getLpWithdrawInstruction<
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountLpMint extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerLp extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: LpWithdrawInput<
    TAccountOwner,
    TAccountConfig,
    TAccountPool,
    TAccountVault,
    TAccountLpMint,
    TAccountUsdcMint,
    TAccountOwnerLp,
    TAccountOwnerUsdc,
    TAccountTokenProgram,
    TAccountInstructions
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): LpWithdrawInstruction<
  TProgramAddress,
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
    TAccountOwnerLp,
    InstructionAccountInputAddress<TAccountOwnerLp>
  >,
  ResolvedInstructionAccountMeta<
    TAccountOwnerUsdc,
    InstructionAccountInputAddress<TAccountOwnerUsdc>
  >,
  ResolvedInstructionAccountMeta<
    TAccountTokenProgram,
    InstructionAccountInputAddress<TAccountTokenProgram>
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
    ownerLp: {
      value: input.ownerLp ?? null,
      isSigner: false,
      isWritable: true,
    },
    ownerUsdc: {
      value: input.ownerUsdc ?? null,
      isSigner: false,
      isWritable: true,
    },
    tokenProgram: {
      value: input.tokenProgram ?? null,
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
  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("lpMint", accounts.lpMint),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerLp", accounts.ownerLp),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("instructions", accounts.instructions),
    ],
    data: getLpWithdrawInstructionDataEncoder().encode(
      args as LpWithdrawInstructionDataArgs,
    ),
    programAddress,
  } as LpWithdrawInstruction<
    TProgramAddress,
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
      TAccountOwnerLp,
      InstructionAccountInputAddress<TAccountOwnerLp>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwnerUsdc,
      InstructionAccountInputAddress<TAccountOwnerUsdc>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >,
    ResolvedInstructionAccountMeta<
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
    >
  >);
}

export type ParsedLpWithdrawInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    owner: TAccountMetas[0];
    config: TAccountMetas[1];
    pool: TAccountMetas[2];
    vault: TAccountMetas[3];
    lpMint: TAccountMetas[4];
    usdcMint: TAccountMetas[5];
    ownerLp: TAccountMetas[6];
    ownerUsdc: TAccountMetas[7];
    tokenProgram: TAccountMetas[8];
    instructions: TAccountMetas[9];
  };
  data: LpWithdrawInstructionData;
};

export function parseLpWithdrawInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedLpWithdrawInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 10) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 10,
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
      owner: getNextAccount(),
      config: getNextAccount(),
      pool: getNextAccount(),
      vault: getNextAccount(),
      lpMint: getNextAccount(),
      usdcMint: getNextAccount(),
      ownerLp: getNextAccount(),
      ownerUsdc: getNextAccount(),
      tokenProgram: getNextAccount(),
      instructions: getNextAccount(),
    },
    data: getLpWithdrawInstructionDataDecoder().decode(instruction.data),
  };
}
