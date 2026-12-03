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
import { findConfigPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const MOVE_REDUCE_ONLY_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([190, 69, 14, 60, 227, 29, 103, 172]);

export function getMoveReduceOnlyDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    MOVE_REDUCE_ONLY_DISCRIMINATOR,
  );
}

export type MoveReduceOnlyInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOperator extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountMarket extends string | AccountMeta<string> = string,
  TRemainingAccounts extends readonly AccountMeta<string>[] = [],
> = Instruction<TProgram> &
  InstructionWithData<ReadonlyUint8Array> &
  InstructionWithAccounts<
    [
      TAccountOperator extends string
        ? ReadonlySignerAccount<TAccountOperator> &
            AccountSignerMeta<TAccountOperator>
        : TAccountOperator,
      TAccountConfig extends string
        ? ReadonlyAccount<TAccountConfig>
        : TAccountConfig,
      TAccountMarket extends string
        ? WritableAccount<TAccountMarket>
        : TAccountMarket,
      ...TRemainingAccounts,
    ]
  >;

export type MoveReduceOnlyInstructionData = {
  discriminator: ReadonlyUint8Array;
  reduceOnlyTs: bigint;
};

export type MoveReduceOnlyInstructionDataArgs = {
  reduceOnlyTs: number | bigint;
};

export function getMoveReduceOnlyInstructionDataEncoder(): FixedSizeEncoder<MoveReduceOnlyInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["reduceOnlyTs", getI64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: MOVE_REDUCE_ONLY_DISCRIMINATOR }),
  );
}

export function getMoveReduceOnlyInstructionDataDecoder(): FixedSizeDecoder<MoveReduceOnlyInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["reduceOnlyTs", getI64Decoder()],
  ]);
}

export function getMoveReduceOnlyInstructionDataCodec(): FixedSizeCodec<
  MoveReduceOnlyInstructionDataArgs,
  MoveReduceOnlyInstructionData
> {
  return combineCodec(
    getMoveReduceOnlyInstructionDataEncoder(),
    getMoveReduceOnlyInstructionDataDecoder(),
  );
}

export type MoveReduceOnlyAsyncInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config?: TAccountConfig;
  market: TAccountMarket;
  reduceOnlyTs: MoveReduceOnlyInstructionDataArgs["reduceOnlyTs"];
};

export async function getMoveReduceOnlyInstructionAsync<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: MoveReduceOnlyAsyncInput<
    TAccountOperator,
    TAccountConfig,
    TAccountMarket
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  MoveReduceOnlyInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountOperator,
      InstructionAccountInputAddress<TAccountOperator>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarket,
      InstructionAccountInputAddress<TAccountMarket>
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
    operator: {
      value: input.operator ?? null,
      isSigner: true,
      isWritable: false,
    },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  const args = { ...input };

  if (!accounts.config.value) {
    accounts.config.value = await findConfigPda({ programAddress });
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("market", accounts.market),
    ],
    data: getMoveReduceOnlyInstructionDataEncoder().encode(
      args as MoveReduceOnlyInstructionDataArgs,
    ),
    programAddress,
  } as MoveReduceOnlyInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountOperator,
      InstructionAccountInputAddress<TAccountOperator>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarket,
      InstructionAccountInputAddress<TAccountMarket>
    >
  >);
}

export type MoveReduceOnlyInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config: TAccountConfig;
  market: TAccountMarket;
  reduceOnlyTs: MoveReduceOnlyInstructionDataArgs["reduceOnlyTs"];
};

export function getMoveReduceOnlyInstruction<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: MoveReduceOnlyInput<TAccountOperator, TAccountConfig, TAccountMarket>,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): MoveReduceOnlyInstruction<
  TProgramAddress,
  ResolvedInstructionAccountMeta<
    TAccountOperator,
    InstructionAccountInputAddress<TAccountOperator>
  >,
  ResolvedInstructionAccountMeta<
    TAccountConfig,
    InstructionAccountInputAddress<TAccountConfig>
  >,
  ResolvedInstructionAccountMeta<
    TAccountMarket,
    InstructionAccountInputAddress<TAccountMarket>
  >
> {
  const programAddressInput = config?.programAddress ?? VAULT_PROGRAM_ADDRESS;
  const programAddress =
    typeof programAddressInput === "string"
      ? programAddressInput
      : programAddressInput.address;

  const getAccountMeta = getAccountMetaFactory(programAddress, "programId");

  const originalAccounts = {
    operator: {
      value: input.operator ?? null,
      isSigner: true,
      isWritable: false,
    },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  const args = { ...input };

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("market", accounts.market),
    ],
    data: getMoveReduceOnlyInstructionDataEncoder().encode(
      args as MoveReduceOnlyInstructionDataArgs,
    ),
    programAddress,
  } as MoveReduceOnlyInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountOperator,
      InstructionAccountInputAddress<TAccountOperator>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarket,
      InstructionAccountInputAddress<TAccountMarket>
    >
  >);
}

export type ParsedMoveReduceOnlyInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    operator: TAccountMetas[0];
    config: TAccountMetas[1];
    market: TAccountMetas[2];
  };
  data: MoveReduceOnlyInstructionData;
};

export function parseMoveReduceOnlyInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedMoveReduceOnlyInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 3) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 3,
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
      operator: getNextAccount(),
      config: getNextAccount(),
      market: getNextAccount(),
    },
    data: getMoveReduceOnlyInstructionDataDecoder().decode(instruction.data),
  };
}
