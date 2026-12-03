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

export const REDUCE_POSITION_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array(
  [96, 202, 33, 80, 24, 197, 33, 77],
);

export function getReducePositionDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    REDUCE_POSITION_DISCRIMINATOR,
  );
}

export type ReducePositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOwner extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountInstructions extends string | AccountMeta<string> =
    "Sysvar1nstructions1111111111111111111111111",
  TAccountPool extends string | AccountMeta<string> = string,
  TAccountMarket extends string | AccountMeta<string> = string,
  TAccountPosition extends string | AccountMeta<string> = string,
  TAccountVault extends string | AccountMeta<string> = string,
  TAccountInsuranceVault extends string | AccountMeta<string> = string,
  TAccountUsdcMint extends string | AccountMeta<string> = string,
  TAccountOwnerUsdc extends string | AccountMeta<string> = string,
  TAccountTokenProgram extends string | AccountMeta<string> =
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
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
      TAccountInstructions extends string
        ? ReadonlyAccount<TAccountInstructions>
        : TAccountInstructions,
      TAccountPool extends string
        ? WritableAccount<TAccountPool>
        : TAccountPool,
      TAccountMarket extends string
        ? WritableAccount<TAccountMarket>
        : TAccountMarket,
      TAccountPosition extends string
        ? WritableAccount<TAccountPosition>
        : TAccountPosition,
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
      TAccountTokenProgram extends string
        ? ReadonlyAccount<TAccountTokenProgram>
        : TAccountTokenProgram,
      ...TRemainingAccounts,
    ]
  >;

export type ReducePositionInstructionData = {
  discriminator: ReadonlyUint8Array;
  closeShares: bigint;
  price: bigint;
  priceTs: bigint;
  expiry: bigint;
};

export type ReducePositionInstructionDataArgs = {
  closeShares: number | bigint;
  price: number | bigint;
  priceTs: number | bigint;
  expiry: number | bigint;
};

export function getReducePositionInstructionDataEncoder(): FixedSizeEncoder<ReducePositionInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["closeShares", getU64Encoder()],
      ["price", getU64Encoder()],
      ["priceTs", getI64Encoder()],
      ["expiry", getI64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: REDUCE_POSITION_DISCRIMINATOR }),
  );
}

export function getReducePositionInstructionDataDecoder(): FixedSizeDecoder<ReducePositionInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["closeShares", getU64Decoder()],
    ["price", getU64Decoder()],
    ["priceTs", getI64Decoder()],
    ["expiry", getI64Decoder()],
  ]);
}

export function getReducePositionInstructionDataCodec(): FixedSizeCodec<
  ReducePositionInstructionDataArgs,
  ReducePositionInstructionData
> {
  return combineCodec(
    getReducePositionInstructionDataEncoder(),
    getReducePositionInstructionDataDecoder(),
  );
}

export type ReducePositionAsyncInput<
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  owner: TAccountOwner;
  config?: TAccountConfig;
  instructions?: TAccountInstructions;
  pool?: TAccountPool;
  market: TAccountMarket;
  position: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  closeShares: ReducePositionInstructionDataArgs["closeShares"];
  price: ReducePositionInstructionDataArgs["price"];
  priceTs: ReducePositionInstructionDataArgs["priceTs"];
  expiry: ReducePositionInstructionDataArgs["expiry"];
};

export async function getReducePositionInstructionAsync<
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: ReducePositionAsyncInput<
    TAccountOwner,
    TAccountConfig,
    TAccountInstructions,
    TAccountPool,
    TAccountMarket,
    TAccountPosition,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountTokenProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  ReducePositionInstruction<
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
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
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
      TAccountPosition,
      InstructionAccountInputAddress<TAccountPosition>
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
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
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
    instructions: {
      value: input.instructions ?? null,
      isSigner: false,
      isWritable: false,
    },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
    position: {
      value: input.position ?? null,
      isSigner: false,
      isWritable: true,
    },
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
    tokenProgram: {
      value: input.tokenProgram ?? null,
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
  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }
  if (!accounts.pool.value) {
    accounts.pool.value = await findPoolPda({ programAddress });
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("instructions", accounts.instructions),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getReducePositionInstructionDataEncoder().encode(
      args as ReducePositionInstructionDataArgs,
    ),
    programAddress,
  } as ReducePositionInstruction<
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
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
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
      TAccountPosition,
      InstructionAccountInputAddress<TAccountPosition>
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
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >
  >);
}

export type ReducePositionInput<
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  owner: TAccountOwner;
  config: TAccountConfig;
  instructions?: TAccountInstructions;
  pool: TAccountPool;
  market: TAccountMarket;
  position: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  closeShares: ReducePositionInstructionDataArgs["closeShares"];
  price: ReducePositionInstructionDataArgs["price"];
  priceTs: ReducePositionInstructionDataArgs["priceTs"];
  expiry: ReducePositionInstructionDataArgs["expiry"];
};

export function getReducePositionInstruction<
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: ReducePositionInput<
    TAccountOwner,
    TAccountConfig,
    TAccountInstructions,
    TAccountPool,
    TAccountMarket,
    TAccountPosition,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountTokenProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): ReducePositionInstruction<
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
    TAccountInstructions,
    InstructionAccountInputAddress<TAccountInstructions>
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
    TAccountPosition,
    InstructionAccountInputAddress<TAccountPosition>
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
    TAccountTokenProgram,
    InstructionAccountInputAddress<TAccountTokenProgram>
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
    instructions: {
      value: input.instructions ?? null,
      isSigner: false,
      isWritable: false,
    },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
    position: {
      value: input.position ?? null,
      isSigner: false,
      isWritable: true,
    },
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
    tokenProgram: {
      value: input.tokenProgram ?? null,
      isSigner: false,
      isWritable: false,
    },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  const args = { ...input };

  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("instructions", accounts.instructions),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getReducePositionInstructionDataEncoder().encode(
      args as ReducePositionInstructionDataArgs,
    ),
    programAddress,
  } as ReducePositionInstruction<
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
      TAccountInstructions,
      InstructionAccountInputAddress<TAccountInstructions>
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
      TAccountPosition,
      InstructionAccountInputAddress<TAccountPosition>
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
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >
  >);
}

export type ParsedReducePositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    owner: TAccountMetas[0];
    config: TAccountMetas[1];
    instructions: TAccountMetas[2];
    pool: TAccountMetas[3];
    market: TAccountMetas[4];
    position: TAccountMetas[5];
    vault: TAccountMetas[6];
    insuranceVault: TAccountMetas[7];
    usdcMint: TAccountMetas[8];
    ownerUsdc: TAccountMetas[9];
    tokenProgram: TAccountMetas[10];
  };
  data: ReducePositionInstructionData;
};

export function parseReducePositionInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedReducePositionInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 11) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 11,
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
      instructions: getNextAccount(),
      pool: getNextAccount(),
      market: getNextAccount(),
      position: getNextAccount(),
      vault: getNextAccount(),
      insuranceVault: getNextAccount(),
      usdcMint: getNextAccount(),
      ownerUsdc: getNextAccount(),
      tokenProgram: getNextAccount(),
    },
    data: getReducePositionInstructionDataDecoder().decode(instruction.data),
  };
}
