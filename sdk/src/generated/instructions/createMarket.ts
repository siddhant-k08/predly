import {
  addDecoderSizePrefix,
  addEncoderSizePrefix,
  combineCodec,
  fixDecoderSize,
  fixEncoderSize,
  getBytesDecoder,
  getBytesEncoder,
  getI64Decoder,
  getI64Encoder,
  getStructDecoder,
  getStructEncoder,
  getU32Decoder,
  getU32Encoder,
  getU8Decoder,
  getU8Encoder,
  getUtf8Decoder,
  getUtf8Encoder,
  SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
  SolanaError,
  transformEncoder,
  type AccountMeta,
  type AccountSignerMeta,
  type Address,
  type Codec,
  type Decoder,
  type Encoder,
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
  getNonNullResolvedInstructionInput,
  type InstructionAccountInput,
  type InstructionAccountInputAddress,
  type InstructionSignerInput,
  type ResolvedInstructionAccount,
  type ResolvedInstructionAccountMeta,
} from "@solana/program-client-core";
import { findConfigPda, findMarketPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const CREATE_MARKET_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  103, 226, 97, 235, 200, 188, 251, 254,
]);

export function getCreateMarketDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    CREATE_MARKET_DISCRIMINATOR,
  );
}

export type CreateMarketInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOperator extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountMarket extends string | AccountMeta<string> = string,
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
        ? WritableAccount<TAccountMarket>
        : TAccountMarket,
      TAccountSystemProgram extends string
        ? ReadonlyAccount<TAccountSystemProgram>
        : TAccountSystemProgram,
      ...TRemainingAccounts,
    ]
  >;

export type CreateMarketInstructionData = {
  discriminator: ReadonlyUint8Array;
  marketId: ReadonlyUint8Array;
  source: number;
  sourceId: string;
  closeTs: bigint;
  reduceOnlyTs: bigint;
  riskTier: number;
};

export type CreateMarketInstructionDataArgs = {
  marketId: ReadonlyUint8Array;
  source: number;
  sourceId: string;
  closeTs: number | bigint;
  reduceOnlyTs: number | bigint;
  riskTier: number;
};

export function getCreateMarketInstructionDataEncoder(): Encoder<CreateMarketInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["marketId", fixEncoderSize(getBytesEncoder(), 32)],
      ["source", getU8Encoder()],
      ["sourceId", addEncoderSizePrefix(getUtf8Encoder(), getU32Encoder())],
      ["closeTs", getI64Encoder()],
      ["reduceOnlyTs", getI64Encoder()],
      ["riskTier", getU8Encoder()],
    ]),
    (value) => ({ ...value, discriminator: CREATE_MARKET_DISCRIMINATOR }),
  );
}

export function getCreateMarketInstructionDataDecoder(): Decoder<CreateMarketInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["marketId", fixDecoderSize(getBytesDecoder(), 32)],
    ["source", getU8Decoder()],
    ["sourceId", addDecoderSizePrefix(getUtf8Decoder(), getU32Decoder())],
    ["closeTs", getI64Decoder()],
    ["reduceOnlyTs", getI64Decoder()],
    ["riskTier", getU8Decoder()],
  ]);
}

export function getCreateMarketInstructionDataCodec(): Codec<
  CreateMarketInstructionDataArgs,
  CreateMarketInstructionData
> {
  return combineCodec(
    getCreateMarketInstructionDataEncoder(),
    getCreateMarketInstructionDataDecoder(),
  );
}

export type CreateMarketAsyncInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config?: TAccountConfig;
  market?: TAccountMarket;
  systemProgram?: TAccountSystemProgram;
  marketId: CreateMarketInstructionDataArgs["marketId"];
  source: CreateMarketInstructionDataArgs["source"];
  sourceId: CreateMarketInstructionDataArgs["sourceId"];
  closeTs: CreateMarketInstructionDataArgs["closeTs"];
  reduceOnlyTs: CreateMarketInstructionDataArgs["reduceOnlyTs"];
  riskTier: CreateMarketInstructionDataArgs["riskTier"];
};

export async function getCreateMarketInstructionAsync<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: CreateMarketAsyncInput<
    TAccountOperator,
    TAccountConfig,
    TAccountMarket,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  CreateMarketInstruction<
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
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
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
  if (!accounts.market.value) {
    accounts.market.value = await findMarketPda(
      {
        marketId: getNonNullResolvedInstructionInput("marketId", args.marketId),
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
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getCreateMarketInstructionDataEncoder().encode(
      args as CreateMarketInstructionDataArgs,
    ),
    programAddress,
  } as CreateMarketInstruction<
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
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type CreateMarketInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config: TAccountConfig;
  market: TAccountMarket;
  systemProgram?: TAccountSystemProgram;
  marketId: CreateMarketInstructionDataArgs["marketId"];
  source: CreateMarketInstructionDataArgs["source"];
  sourceId: CreateMarketInstructionDataArgs["sourceId"];
  closeTs: CreateMarketInstructionDataArgs["closeTs"];
  reduceOnlyTs: CreateMarketInstructionDataArgs["reduceOnlyTs"];
  riskTier: CreateMarketInstructionDataArgs["riskTier"];
};

export function getCreateMarketInstruction<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: CreateMarketInput<
    TAccountOperator,
    TAccountConfig,
    TAccountMarket,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): CreateMarketInstruction<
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
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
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
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getCreateMarketInstructionDataEncoder().encode(
      args as CreateMarketInstructionDataArgs,
    ),
    programAddress,
  } as CreateMarketInstruction<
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
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type ParsedCreateMarketInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    operator: TAccountMetas[0];
    config: TAccountMetas[1];
    market: TAccountMetas[2];
    systemProgram: TAccountMetas[3];
  };
  data: CreateMarketInstructionData;
};

export function parseCreateMarketInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedCreateMarketInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 4) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 4,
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
      systemProgram: getNextAccount(),
    },
    data: getCreateMarketInstructionDataDecoder().decode(instruction.data),
  };
}
