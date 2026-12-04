import {
  combineCodec,
  fixDecoderSize,
  fixEncoderSize,
  getBytesDecoder,
  getBytesEncoder,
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
  getAddressFromResolvedInstructionAccount,
  type InstructionAccountInput,
  type InstructionAccountInputAddress,
  type InstructionSignerInput,
  type ResolvedInstructionAccount,
  type ResolvedInstructionAccountMeta,
} from "@solana/program-client-core";
import { findConfigPda, findMarketRiskPda, findPoolPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const FREEZE_CLOSING_SNAPSHOT_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([72, 200, 132, 169, 152, 42, 183, 182]);

export function getFreezeClosingSnapshotDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    FREEZE_CLOSING_SNAPSHOT_DISCRIMINATOR,
  );
}

export type FreezeClosingSnapshotInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOperator extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountMarket extends string | AccountMeta<string> = string,
  TAccountMarketRisk extends string | AccountMeta<string> = string,
  TAccountPool extends string | AccountMeta<string> = string,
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
      TAccountMarketRisk extends string
        ? ReadonlyAccount<TAccountMarketRisk>
        : TAccountMarketRisk,
      TAccountPool extends string
        ? WritableAccount<TAccountPool>
        : TAccountPool,
      ...TRemainingAccounts,
    ]
  >;

export type FreezeClosingSnapshotInstructionData = {
  discriminator: ReadonlyUint8Array;
};

export type FreezeClosingSnapshotInstructionDataArgs = {};

export function getFreezeClosingSnapshotInstructionDataEncoder(): FixedSizeEncoder<FreezeClosingSnapshotInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([["discriminator", fixEncoderSize(getBytesEncoder(), 8)]]),
    (value) => ({
      ...value,
      discriminator: FREEZE_CLOSING_SNAPSHOT_DISCRIMINATOR,
    }),
  );
}

export function getFreezeClosingSnapshotInstructionDataDecoder(): FixedSizeDecoder<FreezeClosingSnapshotInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
  ]);
}

export function getFreezeClosingSnapshotInstructionDataCodec(): FixedSizeCodec<
  FreezeClosingSnapshotInstructionDataArgs,
  FreezeClosingSnapshotInstructionData
> {
  return combineCodec(
    getFreezeClosingSnapshotInstructionDataEncoder(),
    getFreezeClosingSnapshotInstructionDataDecoder(),
  );
}

export type FreezeClosingSnapshotAsyncInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config?: TAccountConfig;
  market: TAccountMarket;
  marketRisk?: TAccountMarketRisk;
  pool?: TAccountPool;
};

export async function getFreezeClosingSnapshotInstructionAsync<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: FreezeClosingSnapshotAsyncInput<
    TAccountOperator,
    TAccountConfig,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountPool
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  FreezeClosingSnapshotInstruction<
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
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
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
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: false,
    },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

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
  if (!accounts.pool.value) {
    accounts.pool.value = await findPoolPda({ programAddress });
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("pool", accounts.pool),
    ],
    data: getFreezeClosingSnapshotInstructionDataEncoder().encode({}),
    programAddress,
  } as FreezeClosingSnapshotInstruction<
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
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
    >
  >);
}

export type FreezeClosingSnapshotInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config: TAccountConfig;
  market: TAccountMarket;
  marketRisk: TAccountMarketRisk;
  pool?: TAccountPool;
};

export function getFreezeClosingSnapshotInstruction<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: FreezeClosingSnapshotInput<
    TAccountOperator,
    TAccountConfig,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountPool
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): FreezeClosingSnapshotInstruction<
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
    TAccountPool,
    InstructionAccountInputAddress<TAccountPool>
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
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: false,
    },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("pool", accounts.pool),
    ],
    data: getFreezeClosingSnapshotInstructionDataEncoder().encode({}),
    programAddress,
  } as FreezeClosingSnapshotInstruction<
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
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
    >
  >);
}

export type ParsedFreezeClosingSnapshotInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    operator: TAccountMetas[0];
    config: TAccountMetas[1];
    market: TAccountMetas[2];
    marketRisk: TAccountMetas[3];
    pool?: TAccountMetas[4] | undefined;
  };
  data: FreezeClosingSnapshotInstructionData;
};

export function parseFreezeClosingSnapshotInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedFreezeClosingSnapshotInstruction<TProgram, TAccountMetas> {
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
  const getNextOptionalAccount = () => {
    const accountMeta = getNextAccount();
    return accountMeta.address === VAULT_PROGRAM_ADDRESS
      ? undefined
      : accountMeta;
  };
  return {
    programAddress: instruction.programAddress,
    accounts: {
      operator: getNextAccount(),
      config: getNextAccount(),
      market: getNextAccount(),
      marketRisk: getNextAccount(),
      pool: getNextOptionalAccount(),
    },
    data: getFreezeClosingSnapshotInstructionDataDecoder().decode(
      instruction.data,
    ),
  };
}
