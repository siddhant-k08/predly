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
import { findClaimPda, findConfigPda, findMintAuthorityPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const FAUCET_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  0, 98, 59, 30, 144, 142, 113, 12,
]);

export function getFaucetDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(FAUCET_DISCRIMINATOR);
}

export type FaucetInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountPayer extends string | AccountMeta<string> = string,
  TAccountUser extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountUsdcMint extends string | AccountMeta<string> = string,
  TAccountMintAuthority extends string | AccountMeta<string> = string,
  TAccountClaim extends string | AccountMeta<string> = string,
  TAccountUserUsdc extends string | AccountMeta<string> = string,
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
      TAccountPayer extends string
        ? WritableSignerAccount<TAccountPayer> &
            AccountSignerMeta<TAccountPayer>
        : TAccountPayer,
      TAccountUser extends string
        ? ReadonlySignerAccount<TAccountUser> & AccountSignerMeta<TAccountUser>
        : TAccountUser,
      TAccountConfig extends string
        ? ReadonlyAccount<TAccountConfig>
        : TAccountConfig,
      TAccountUsdcMint extends string
        ? WritableAccount<TAccountUsdcMint>
        : TAccountUsdcMint,
      TAccountMintAuthority extends string
        ? ReadonlyAccount<TAccountMintAuthority>
        : TAccountMintAuthority,
      TAccountClaim extends string
        ? WritableAccount<TAccountClaim>
        : TAccountClaim,
      TAccountUserUsdc extends string
        ? WritableAccount<TAccountUserUsdc>
        : TAccountUserUsdc,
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

export type FaucetInstructionData = {
  discriminator: ReadonlyUint8Array;
  amount: bigint;
};

export type FaucetInstructionDataArgs = { amount: number | bigint };

export function getFaucetInstructionDataEncoder(): FixedSizeEncoder<FaucetInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["amount", getU64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: FAUCET_DISCRIMINATOR }),
  );
}

export function getFaucetInstructionDataDecoder(): FixedSizeDecoder<FaucetInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["amount", getU64Decoder()],
  ]);
}

export function getFaucetInstructionDataCodec(): FixedSizeCodec<
  FaucetInstructionDataArgs,
  FaucetInstructionData
> {
  return combineCodec(
    getFaucetInstructionDataEncoder(),
    getFaucetInstructionDataDecoder(),
  );
}

export type FaucetAsyncInput<
  TAccountPayer extends InstructionSignerInput = InstructionSignerInput,
  TAccountUser extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountClaim extends InstructionAccountInput = InstructionAccountInput,
  TAccountUserUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  payer: TAccountPayer;
  user: TAccountUser;
  config?: TAccountConfig;
  usdcMint: TAccountUsdcMint;
  mintAuthority?: TAccountMintAuthority;
  claim?: TAccountClaim;
  userUsdc?: TAccountUserUsdc;
  tokenProgram?: TAccountTokenProgram;
  associatedTokenProgram?: TAccountAssociatedTokenProgram;
  systemProgram?: TAccountSystemProgram;
  amount: FaucetInstructionDataArgs["amount"];
};

export async function getFaucetInstructionAsync<
  TAccountPayer extends InstructionSignerInput,
  TAccountUser extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput,
  TAccountClaim extends InstructionAccountInput,
  TAccountUserUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: FaucetAsyncInput<
    TAccountPayer,
    TAccountUser,
    TAccountConfig,
    TAccountUsdcMint,
    TAccountMintAuthority,
    TAccountClaim,
    TAccountUserUsdc,
    TAccountTokenProgram,
    TAccountAssociatedTokenProgram,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  FaucetInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUser,
      InstructionAccountInputAddress<TAccountUser>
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
      TAccountClaim,
      InstructionAccountInputAddress<TAccountClaim>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUserUsdc,
      InstructionAccountInputAddress<TAccountUserUsdc>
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
    payer: { value: input.payer ?? null, isSigner: true, isWritable: true },
    user: { value: input.user ?? null, isSigner: true, isWritable: false },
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
    claim: { value: input.claim ?? null, isSigner: false, isWritable: true },
    userUsdc: {
      value: input.userUsdc ?? null,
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

  const args = { ...input };

  if (!accounts.config.value) {
    accounts.config.value = await findConfigPda({ programAddress });
  }
  if (!accounts.mintAuthority.value) {
    accounts.mintAuthority.value = await findMintAuthorityPda({
      programAddress,
    });
  }
  if (!accounts.claim.value) {
    accounts.claim.value = await findClaimPda(
      {
        user: getAddressFromResolvedInstructionAccount(
          "user",
          accounts.user.value,
        ),
      },
      { programAddress },
    );
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }
  if (!accounts.userUsdc.value) {
    accounts.userUsdc.value = await getProgramDerivedAddress({
      programAddress:
        "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as Address<"ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL">,
      seeds: [
        getAddressEncoder().encode(
          getAddressFromResolvedInstructionAccount("user", accounts.user.value),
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
      getAccountMeta("payer", accounts.payer),
      getAccountMeta("user", accounts.user),
      getAccountMeta("config", accounts.config),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("mintAuthority", accounts.mintAuthority),
      getAccountMeta("claim", accounts.claim),
      getAccountMeta("userUsdc", accounts.userUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("associatedTokenProgram", accounts.associatedTokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getFaucetInstructionDataEncoder().encode(
      args as FaucetInstructionDataArgs,
    ),
    programAddress,
  } as FaucetInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUser,
      InstructionAccountInputAddress<TAccountUser>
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
      TAccountClaim,
      InstructionAccountInputAddress<TAccountClaim>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUserUsdc,
      InstructionAccountInputAddress<TAccountUserUsdc>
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

export type FaucetInput<
  TAccountPayer extends InstructionSignerInput = InstructionSignerInput,
  TAccountUser extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountClaim extends InstructionAccountInput = InstructionAccountInput,
  TAccountUserUsdc extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  payer: TAccountPayer;
  user: TAccountUser;
  config: TAccountConfig;
  usdcMint: TAccountUsdcMint;
  mintAuthority: TAccountMintAuthority;
  claim: TAccountClaim;
  userUsdc: TAccountUserUsdc;
  tokenProgram?: TAccountTokenProgram;
  associatedTokenProgram?: TAccountAssociatedTokenProgram;
  systemProgram?: TAccountSystemProgram;
  amount: FaucetInstructionDataArgs["amount"];
};

export function getFaucetInstruction<
  TAccountPayer extends InstructionSignerInput,
  TAccountUser extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountMintAuthority extends InstructionAccountInput,
  TAccountClaim extends InstructionAccountInput,
  TAccountUserUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountAssociatedTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: FaucetInput<
    TAccountPayer,
    TAccountUser,
    TAccountConfig,
    TAccountUsdcMint,
    TAccountMintAuthority,
    TAccountClaim,
    TAccountUserUsdc,
    TAccountTokenProgram,
    TAccountAssociatedTokenProgram,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): FaucetInstruction<
  TProgramAddress,
  ResolvedInstructionAccountMeta<
    TAccountPayer,
    InstructionAccountInputAddress<TAccountPayer>
  >,
  ResolvedInstructionAccountMeta<
    TAccountUser,
    InstructionAccountInputAddress<TAccountUser>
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
    TAccountClaim,
    InstructionAccountInputAddress<TAccountClaim>
  >,
  ResolvedInstructionAccountMeta<
    TAccountUserUsdc,
    InstructionAccountInputAddress<TAccountUserUsdc>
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
    payer: { value: input.payer ?? null, isSigner: true, isWritable: true },
    user: { value: input.user ?? null, isSigner: true, isWritable: false },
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
    claim: { value: input.claim ?? null, isSigner: false, isWritable: true },
    userUsdc: {
      value: input.userUsdc ?? null,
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

  return Object.freeze({
    accounts: [
      getAccountMeta("payer", accounts.payer),
      getAccountMeta("user", accounts.user),
      getAccountMeta("config", accounts.config),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("mintAuthority", accounts.mintAuthority),
      getAccountMeta("claim", accounts.claim),
      getAccountMeta("userUsdc", accounts.userUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("associatedTokenProgram", accounts.associatedTokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getFaucetInstructionDataEncoder().encode(
      args as FaucetInstructionDataArgs,
    ),
    programAddress,
  } as FaucetInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUser,
      InstructionAccountInputAddress<TAccountUser>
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
      TAccountClaim,
      InstructionAccountInputAddress<TAccountClaim>
    >,
    ResolvedInstructionAccountMeta<
      TAccountUserUsdc,
      InstructionAccountInputAddress<TAccountUserUsdc>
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

export type ParsedFaucetInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    payer: TAccountMetas[0];
    user: TAccountMetas[1];
    config: TAccountMetas[2];
    usdcMint: TAccountMetas[3];
    mintAuthority: TAccountMetas[4];
    claim: TAccountMetas[5];
    userUsdc: TAccountMetas[6];
    tokenProgram: TAccountMetas[7];
    associatedTokenProgram: TAccountMetas[8];
    systemProgram: TAccountMetas[9];
  };
  data: FaucetInstructionData;
};

export function parseFaucetInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedFaucetInstruction<TProgram, TAccountMetas> {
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
      payer: getNextAccount(),
      user: getNextAccount(),
      config: getNextAccount(),
      usdcMint: getNextAccount(),
      mintAuthority: getNextAccount(),
      claim: getNextAccount(),
      userUsdc: getNextAccount(),
      tokenProgram: getNextAccount(),
      associatedTokenProgram: getNextAccount(),
      systemProgram: getNextAccount(),
    },
    data: getFaucetInstructionDataDecoder().decode(instruction.data),
  };
}
