import {
  combineCodec,
  fixDecoderSize,
  fixEncoderSize,
  getBytesDecoder,
  getBytesEncoder,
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

export const ADD_MARGIN_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  211, 238, 238, 90, 223, 228, 228, 76,
]);

export function getAddMarginDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(ADD_MARGIN_DISCRIMINATOR);
}

export type AddMarginInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOwner extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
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

export type AddMarginInstructionData = {
  discriminator: ReadonlyUint8Array;
  amount: bigint;
};

export type AddMarginInstructionDataArgs = { amount: number | bigint };

export function getAddMarginInstructionDataEncoder(): FixedSizeEncoder<AddMarginInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["amount", getU64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: ADD_MARGIN_DISCRIMINATOR }),
  );
}

export function getAddMarginInstructionDataDecoder(): FixedSizeDecoder<AddMarginInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["amount", getU64Decoder()],
  ]);
}

export function getAddMarginInstructionDataCodec(): FixedSizeCodec<
  AddMarginInstructionDataArgs,
  AddMarginInstructionData
> {
  return combineCodec(
    getAddMarginInstructionDataEncoder(),
    getAddMarginInstructionDataDecoder(),
  );
}

export type AddMarginAsyncInput<
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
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
  pool?: TAccountPool;
  market: TAccountMarket;
  position: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  amount: AddMarginInstructionDataArgs["amount"];
};

export async function getAddMarginInstructionAsync<
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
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
  input: AddMarginAsyncInput<
    TAccountOwner,
    TAccountConfig,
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
  AddMarginInstruction<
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
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getAddMarginInstructionDataEncoder().encode(
      args as AddMarginInstructionDataArgs,
    ),
    programAddress,
  } as AddMarginInstruction<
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

export type AddMarginInput<
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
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
  pool: TAccountPool;
  market: TAccountMarket;
  position: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  amount: AddMarginInstructionDataArgs["amount"];
};

export function getAddMarginInstruction<
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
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
  input: AddMarginInput<
    TAccountOwner,
    TAccountConfig,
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
): AddMarginInstruction<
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

  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getAddMarginInstructionDataEncoder().encode(
      args as AddMarginInstructionDataArgs,
    ),
    programAddress,
  } as AddMarginInstruction<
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

export type ParsedAddMarginInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    owner: TAccountMetas[0];
    config: TAccountMetas[1];
    pool: TAccountMetas[2];
    market: TAccountMetas[3];
    position: TAccountMetas[4];
    vault: TAccountMetas[5];
    insuranceVault: TAccountMetas[6];
    usdcMint: TAccountMetas[7];
    ownerUsdc: TAccountMetas[8];
    tokenProgram: TAccountMetas[9];
  };
  data: AddMarginInstructionData;
};

export function parseAddMarginInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedAddMarginInstruction<TProgram, TAccountMetas> {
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
      market: getNextAccount(),
      position: getNextAccount(),
      vault: getNextAccount(),
      insuranceVault: getNextAccount(),
      usdcMint: getNextAccount(),
      ownerUsdc: getNextAccount(),
      tokenProgram: getNextAccount(),
    },
    data: getAddMarginInstructionDataDecoder().decode(instruction.data),
  };
}
