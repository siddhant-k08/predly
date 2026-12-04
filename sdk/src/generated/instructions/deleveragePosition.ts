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

export const DELEVERAGE_POSITION_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([163, 20, 150, 243, 108, 58, 202, 73]);

export function getDeleveragePositionDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    DELEVERAGE_POSITION_DISCRIMINATOR,
  );
}

export type DeleveragePositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountOperator extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountPool extends string | AccountMeta<string> = string,
  TAccountMarket extends string | AccountMeta<string> = string,
  TAccountMarketRisk extends string | AccountMeta<string> = string,
  TAccountPosition extends string | AccountMeta<string> = string,
  TAccountVault extends string | AccountMeta<string> = string,
  TAccountInsuranceVault extends string | AccountMeta<string> = string,
  TAccountUsdcMint extends string | AccountMeta<string> = string,
  TAccountTokenProgram extends string | AccountMeta<string> =
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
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
      TAccountPool extends string
        ? WritableAccount<TAccountPool>
        : TAccountPool,
      TAccountMarket extends string
        ? WritableAccount<TAccountMarket>
        : TAccountMarket,
      TAccountMarketRisk extends string
        ? ReadonlyAccount<TAccountMarketRisk>
        : TAccountMarketRisk,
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
      TAccountTokenProgram extends string
        ? ReadonlyAccount<TAccountTokenProgram>
        : TAccountTokenProgram,
      ...TRemainingAccounts,
    ]
  >;

export type DeleveragePositionInstructionData = {
  discriminator: ReadonlyUint8Array;
};

export type DeleveragePositionInstructionDataArgs = {};

export function getDeleveragePositionInstructionDataEncoder(): FixedSizeEncoder<DeleveragePositionInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([["discriminator", fixEncoderSize(getBytesEncoder(), 8)]]),
    (value) => ({ ...value, discriminator: DELEVERAGE_POSITION_DISCRIMINATOR }),
  );
}

export function getDeleveragePositionInstructionDataDecoder(): FixedSizeDecoder<DeleveragePositionInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
  ]);
}

export function getDeleveragePositionInstructionDataCodec(): FixedSizeCodec<
  DeleveragePositionInstructionDataArgs,
  DeleveragePositionInstructionData
> {
  return combineCodec(
    getDeleveragePositionInstructionDataEncoder(),
    getDeleveragePositionInstructionDataDecoder(),
  );
}

export type DeleveragePositionAsyncInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config?: TAccountConfig;
  pool?: TAccountPool;
  market: TAccountMarket;
  marketRisk?: TAccountMarketRisk;
  position: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  tokenProgram?: TAccountTokenProgram;
};

export async function getDeleveragePositionInstructionAsync<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: DeleveragePositionAsyncInput<
    TAccountOperator,
    TAccountConfig,
    TAccountPool,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountPosition,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountTokenProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  DeleveragePositionInstruction<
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
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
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
    operator: {
      value: input.operator ?? null,
      isSigner: true,
      isWritable: false,
    },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: false,
    },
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

  if (!accounts.config.value) {
    accounts.config.value = await findConfigPda({ programAddress });
  }
  if (!accounts.pool.value) {
    accounts.pool.value = await findPoolPda({ programAddress });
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
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getDeleveragePositionInstructionDataEncoder().encode({}),
    programAddress,
  } as DeleveragePositionInstruction<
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
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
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
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >
  >);
}

export type DeleveragePositionInput<
  TAccountOperator extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountPool extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput = InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput = InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput = InstructionAccountInput,
  TAccountVault extends InstructionAccountInput = InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput =
    InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput = InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  operator: TAccountOperator;
  config: TAccountConfig;
  pool: TAccountPool;
  market: TAccountMarket;
  marketRisk: TAccountMarketRisk;
  position: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  tokenProgram?: TAccountTokenProgram;
};

export function getDeleveragePositionInstruction<
  TAccountOperator extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountMarketRisk extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: DeleveragePositionInput<
    TAccountOperator,
    TAccountConfig,
    TAccountPool,
    TAccountMarket,
    TAccountMarketRisk,
    TAccountPosition,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountTokenProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): DeleveragePositionInstruction<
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
    TAccountPool,
    InstructionAccountInputAddress<TAccountPool>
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
    operator: {
      value: input.operator ?? null,
      isSigner: true,
      isWritable: false,
    },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    pool: { value: input.pool ?? null, isSigner: false, isWritable: true },
    market: { value: input.market ?? null, isSigner: false, isWritable: true },
    marketRisk: {
      value: input.marketRisk ?? null,
      isSigner: false,
      isWritable: false,
    },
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

  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("operator", accounts.operator),
      getAccountMeta("config", accounts.config),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("marketRisk", accounts.marketRisk),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
    ],
    data: getDeleveragePositionInstructionDataEncoder().encode({}),
    programAddress,
  } as DeleveragePositionInstruction<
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
      TAccountPool,
      InstructionAccountInputAddress<TAccountPool>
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
      TAccountTokenProgram,
      InstructionAccountInputAddress<TAccountTokenProgram>
    >
  >);
}

export type ParsedDeleveragePositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    operator: TAccountMetas[0];
    config: TAccountMetas[1];
    pool: TAccountMetas[2];
    market: TAccountMetas[3];
    marketRisk: TAccountMetas[4];
    position: TAccountMetas[5];
    vault: TAccountMetas[6];
    insuranceVault: TAccountMetas[7];
    usdcMint: TAccountMetas[8];
    tokenProgram: TAccountMetas[9];
  };
  data: DeleveragePositionInstructionData;
};

export function parseDeleveragePositionInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedDeleveragePositionInstruction<TProgram, TAccountMetas> {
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
      operator: getNextAccount(),
      config: getNextAccount(),
      pool: getNextAccount(),
      market: getNextAccount(),
      marketRisk: getNextAccount(),
      position: getNextAccount(),
      vault: getNextAccount(),
      insuranceVault: getNextAccount(),
      usdcMint: getNextAccount(),
      tokenProgram: getNextAccount(),
    },
    data: getDeleveragePositionInstructionDataDecoder().decode(
      instruction.data,
    ),
  };
}
