import {
  combineCodec,
  fixDecoderSize,
  fixEncoderSize,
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
import { findConfigPda, findMarketRiskPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";
import {
  getSourcePhaseDecoder,
  getSourcePhaseEncoder,
  type SourcePhase,
  type SourcePhaseArgs,
} from "../types";

export const PUSH_SNAPSHOT_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  118, 133, 19, 172, 49, 125, 161, 183,
]);

export function getPushSnapshotDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    PUSH_SNAPSHOT_DISCRIMINATOR,
  );
}

export type PushSnapshotInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOperator extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountMarket extends string | AccountMeta<string> = string,
  TAccountMarketRisk extends string | AccountMeta<string> = string,
  TAccountSystemProgram extends string | AccountMeta<string> =
    "11111111111111111111111111111111",
  TRemainingAccounts extends readonly AccountMeta<string>[] = [],
> = Instruction<TProgram> &
  InstructionWithData<ReadonlyUint8Array> &
  InstructionWithAccounts<
    [
      TAccountOperator extends string
        ? WritableSignerAccount<TAccountOperator> &
            AccountSignerMeta<TAccountOperator>
        : TAccountOperator,
      TAccountConfig extends string
        ? ReadonlyAccount<TAccountConfig>
        : TAccountConfig,
      TAccountMarket extends string
        ? ReadonlyAccount<TAccountMarket>
        : TAccountMarket,
      TAccountMarketRisk extends string
        ? WritableAccount<TAccountMarketRisk>
        : TAccountMarketRisk,
      TAccountSystemProgram extends string
        ? ReadonlyAccount<TAccountSystemProgram>
        : TAccountSystemProgram,
      ...TRemainingAccounts,
    ]
  >;

export type PushSnapshotInstructionData = {
  discriminator: ReadonlyUint8Array;
  mark: Array<bigint>;
  index: Array<bigint>;
  priceTs: bigint;
  phase: SourcePhase;
};

export type PushSnapshotInstructionDataArgs = {
  mark: Array<number | bigint>;
  index: Array<number | bigint>;
  priceTs: number | bigint;
  phase: SourcePhaseArgs;
};

export function getPushSnapshotInstructionDataEncoder(): FixedSizeEncoder<PushSnapshotInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["mark", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["index", getArrayEncoder(getU64Encoder(), { size: 2 })],
      ["priceTs", getI64Encoder()],
      ["phase", getSourcePhaseEncoder()],
    ]),
    (value) => ({ ...value, discriminator: PUSH_SNAPSHOT_DISCRIMINATOR }),
  );
}

export function getPushSnapshotInstructionDataDecoder(): FixedSizeDecoder<PushSnapshotInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["mark", getArrayDecoder(getU64Decoder(), { size: 2 })],
    ["index", getArrayDecoder(getU64Decoder(), { size: 2 })],
    ["priceTs", getI64Decoder()],
    ["phase", getSourcePhaseDecoder()],
  ]);
}

export function getPushSnapshotInstructionDataCodec(): FixedSizeCodec<
  PushSnapshotInstructionDataArgs,
  PushSnapshotInstructionData
> {
  return combineCodec(
    getPushSnapshotInstructionDataEncoder(),
    getPushSnapshotInstructionDataDecoder(),
  );
}

export type PushSnapshotAsyncInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config?: TAccountConfig;
  market: TAccountMarket;
  marketRisk?: TAccountMarketRisk;
  systemProgram?: TAccountSystemProgram;
  mark: PushSnapshotInstructionDataArgs["mark"];
  index: PushSnapshotInstructionDataArgs["index"];
  priceTs: PushSnapshotInstructionDataArgs["priceTs"];
  phase: PushSnapshotInstructionDataArgs["phase"];
};

export async function getPushSnapshotInstructionAsync<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: PushSnapshotAsyncInput<
    TAccountOperator,
    TAccountConfig,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  PushSnapshotInstruction<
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarketRisk,
      InstructionAccountInputAddress<TAccountMarketRisk>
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
    operator: {
      value: input.operator ?? null,
      isSigner: true,
      isWritable: true,
    },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    market: { value: input.market ?? null, isSigner: false, isWritable: false },
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: true,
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
  if (!accounts.systemProgram.value) {
    accounts.systemProgram.value =
      "11111111111111111111111111111111" as Address<"11111111111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getPushSnapshotInstructionDataEncoder().encode(
      args as PushSnapshotInstructionDataArgs,
    ),
    programAddress,
  } as PushSnapshotInstruction<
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarketRisk,
      InstructionAccountInputAddress<TAccountMarketRisk>
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type PushSnapshotInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config: TAccountConfig;
  market: TAccountMarket;
  marketRisk: TAccountMarketRisk;
  systemProgram?: TAccountSystemProgram;
  mark: PushSnapshotInstructionDataArgs["mark"];
  index: PushSnapshotInstructionDataArgs["index"];
  priceTs: PushSnapshotInstructionDataArgs["priceTs"];
  phase: PushSnapshotInstructionDataArgs["phase"];
};

export function getPushSnapshotInstruction<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: PushSnapshotInput<
    TAccountOperator,
    TAccountConfig,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): PushSnapshotInstruction<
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
  >,
  ResolvedInstructionAccountMeta<
    TAccountMarketRisk,
    InstructionAccountInputAddress<TAccountMarketRisk>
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
    operator: {
      value: input.operator ?? null,
      isSigner: true,
      isWritable: true,
    },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    market: { value: input.market ?? null, isSigner: false, isWritable: false },
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: true,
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

  if (!accounts.systemProgram.value) {
    accounts.systemProgram.value =
      "11111111111111111111111111111111" as Address<"11111111111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getPushSnapshotInstructionDataEncoder().encode(
      args as PushSnapshotInstructionDataArgs,
    ),
    programAddress,
  } as PushSnapshotInstruction<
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountMarketRisk,
      InstructionAccountInputAddress<TAccountMarketRisk>
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type ParsedPushSnapshotInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    operator: TAccountMetas[0];
    config: TAccountMetas[1];
    market: TAccountMetas[2];
    marketRisk: TAccountMetas[3];
    systemProgram: TAccountMetas[4];
  };
  data: PushSnapshotInstructionData;
};

export function parsePushSnapshotInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedPushSnapshotInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 5) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 5,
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
      marketRisk: getNextAccount(),
      systemProgram: getNextAccount(),
    },
    data: getPushSnapshotInstructionDataDecoder().decode(instruction.data),
  };
}
