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
import { findConfigPda, findMintAuthorityPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const ADMIN_MINT_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  137, 144, 88, 222, 36, 159, 250, 217,
]);

export function getAdminMintDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(ADMIN_MINT_DISCRIMINATOR);
}

export type AdminMintInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountAdmin extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountUsdcMint extends string | AccountMeta<string> = string,
  TAccountMintAuthority extends string | AccountMeta<string> = string,
  TAccountDestination extends string | AccountMeta<string> = string,
  TAccountTokenProgram extends string | AccountMeta<string> =
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  TRemainingAccounts extends readonly AccountMeta<string>[] = [],
> = Instruction<TProgram> &
  InstructionWithData<ReadonlyUint8Array> &
  InstructionWithAccounts<
    [
      TAccountAdmin extends string
        ? ReadonlySignerAccount<TAccountAdmin> &
            AccountSignerMeta<TAccountAdmin>
        : TAccountAdmin,
      TAccountConfig extends string
        ? ReadonlyAccount<TAccountConfig>
        : TAccountConfig,
      TAccountUsdcMint extends string
        ? WritableAccount<TAccountUsdcMint>
        : TAccountUsdcMint,
      TAccountMintAuthority extends string
        ? ReadonlyAccount<TAccountMintAuthority>
        : TAccountMintAuthority,
      TAccountDestination extends string
        ? WritableAccount<TAccountDestination>
        : TAccountDestination,
      TAccountTokenProgram extends string
        ? ReadonlyAccount<TAccountTokenProgram>
        : TAccountTokenProgram,
      ...TRemainingAccounts,
    ]
  >;

export type AdminMintInstructionData = {
  discriminator: ReadonlyUint8Array;
  amount: bigint;
};

export type AdminMintInstructionDataArgs = { amount: number | bigint };

export function getAdminMintInstructionDataEncoder(): FixedSizeEncoder<AdminMintInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["amount", getU64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: ADMIN_MINT_DISCRIMINATOR }),
  );
}

export function getAdminMintInstructionDataDecoder(): FixedSizeDecoder<AdminMintInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["amount", getU64Decoder()],
  ]);
}

export function getAdminMintInstructionDataCodec(): FixedSizeCodec<
  AdminMintInstructionDataArgs,
  AdminMintInstructionData
> {
  return combineCodec(
    getAdminMintInstructionDataEncoder(),
    getAdminMintInstructionDataDecoder(),
  );
}

export type AdminMintAsyncInput<
  TAccountAdmin extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountDestination extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  admin: TAccountAdmin;
  config?: TAccountConfig;
  usdcMint: TAccountUsdcMint;
  mintAuthority?: TAccountMintAuthority;
  destination: TAccountDestination;
  tokenProgram?: TAccountTokenProgram;
  amount: AdminMintInstructionDataArgs["amount"];
};

export async function getAdminMintInstructionAsync<
  TAccountAdmin extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput,
  TAccountDestination extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: AdminMintAsyncInput<
    TAccountAdmin,
    TAccountConfig,
    TAccountUsdcMint,
    TAccountMintAuthority,
    TAccountDestination,
    TAccountTokenProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  AdminMintInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountAdmin,
      InstructionAccountInputAddress<TAccountAdmin>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUsdcMint,
      InstructionAccountInputAddress<TAccountUsdcMint>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMintAuthority,
      InstructionAccountInputAddress<TAccountMintAuthority>
    >,
    ResolvedInstructionAccountMeta<
      TAccountDestination,
      InstructionAccountInputAddress<TAccountDestination>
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
    admin: { value: input.admin ?? null, isSigner: true, isWritable: false },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    usdcMint: {
      value: input.usdcMint ?? null,
      isSigner: false,
      isWritable: true,
    },
    mintAuthority: {
      value: input.mintAuthority ?? null,
      isSigner: false,
      isWritable: false,
    },
    destination: {
      value: input.destination ?? null,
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
  if (!accounts.mintAuthority.value) {
    accounts.mintAuthority.value = await findMintAuthorityPda({
      programAddress,
    });
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("admin", accounts.admin),
      getAccountMeta("config", accounts.config),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("mintAuthority", accounts.mintAuthority),
      getAccountMeta("destination", accounts.destination),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getAdminMintInstructionDataEncoder().encode(
      args as AdminMintInstructionDataArgs,
    ),
    programAddress,
  } as AdminMintInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountAdmin,
      InstructionAccountInputAddress<TAccountAdmin>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUsdcMint,
      InstructionAccountInputAddress<TAccountUsdcMint>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMintAuthority,
      InstructionAccountInputAddress<TAccountMintAuthority>
    >,
    ResolvedInstructionAccountMeta<
      TAccountDestination,
      InstructionAccountInputAddress<TAccountDestination>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >
  >);
}

export type AdminMintInput<
  TAccountAdmin extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountDestination extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  admin: TAccountAdmin;
  config: TAccountConfig;
  usdcMint: TAccountUsdcMint;
  mintAuthority: TAccountMintAuthority;
  destination: TAccountDestination;
  tokenProgram?: TAccountTokenProgram;
  amount: AdminMintInstructionDataArgs["amount"];
};

export function getAdminMintInstruction<
  TAccountAdmin extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput,
  TAccountDestination extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: AdminMintInput<
    TAccountAdmin,
    TAccountConfig,
    TAccountUsdcMint,
    TAccountMintAuthority,
    TAccountDestination,
    TAccountTokenProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): AdminMintInstruction<
  TProgramAddress,
  ResolvedInstructionAccountMeta<
    TAccountAdmin,
    InstructionAccountInputAddress<TAccountAdmin>
  >,
  ResolvedInstructionAccountMeta<
    TAccountConfig,
    InstructionAccountInputAddress<TAccountConfig>
  >,
  ResolvedInstructionAccountMeta<
    TAccountUsdcMint,
    InstructionAccountInputAddress<TAccountUsdcMint>
  >,
  ResolvedInstructionAccountMeta<
    TAccountMintAuthority,
    InstructionAccountInputAddress<TAccountMintAuthority>
  >,
  ResolvedInstructionAccountMeta<
    TAccountDestination,
    InstructionAccountInputAddress<TAccountDestination>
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
    admin: { value: input.admin ?? null, isSigner: true, isWritable: false },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    usdcMint: {
      value: input.usdcMint ?? null,
      isSigner: false,
      isWritable: true,
    },
    mintAuthority: {
      value: input.mintAuthority ?? null,
      isSigner: false,
      isWritable: false,
    },
    destination: {
      value: input.destination ?? null,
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
      getAccountMeta("admin", accounts.admin),
      getAccountMeta("config", accounts.config),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("mintAuthority", accounts.mintAuthority),
      getAccountMeta("destination", accounts.destination),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getAdminMintInstructionDataEncoder().encode(
      args as AdminMintInstructionDataArgs,
    ),
    programAddress,
  } as AdminMintInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountAdmin,
      InstructionAccountInputAddress<TAccountAdmin>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUsdcMint,
      InstructionAccountInputAddress<TAccountUsdcMint>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMintAuthority,
      InstructionAccountInputAddress<TAccountMintAuthority>
    >,
    ResolvedInstructionAccountMeta<
      TAccountDestination,
      InstructionAccountInputAddress<TAccountDestination>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >
  >);
}

export type ParsedAdminMintInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    admin: TAccountMetas[0];
    config: TAccountMetas[1];
    usdcMint: TAccountMetas[2];
    mintAuthority: TAccountMetas[3];
    destination: TAccountMetas[4];
    tokenProgram: TAccountMetas[5];
  };
  data: AdminMintInstructionData;
};

export function parseAdminMintInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedAdminMintInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 6) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 6,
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
      admin: getNextAccount(),
      config: getNextAccount(),
      usdcMint: getNextAccount(),
      mintAuthority: getNextAccount(),
      destination: getNextAccount(),
      tokenProgram: getNextAccount(),
    },
    data: getAdminMintInstructionDataDecoder().decode(instruction.data),
  };
}
