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
  getU32Decoder,
  getU32Encoder,
  getU64Decoder,
  getU64Encoder,
  getU8Decoder,
  getU8Encoder,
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
  getNonNullResolvedInstructionInput,
  type InstructionAccountInput,
  type InstructionAccountInputAddress,
  type InstructionSignerInput,
  type ResolvedInstructionAccount,
  type ResolvedInstructionAccountMeta,
} from "@solana/program-client-core";
import {
  findConfigPda,
  findPoolPda,
  findPositionPda,
  findTraderStatePda,
} from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const OPEN_POSITION_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  135, 128, 47, 77, 15, 152, 240, 49,
]);

export function getOpenPositionDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    OPEN_POSITION_DISCRIMINATOR,
  );
}

export type OpenPositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountPayer extends string | AccountMeta<string> = string,
  TAccountOwner extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountTraderState extends string | AccountMeta<string> = string,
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
      TAccountOwner extends string
        ? ReadonlySignerAccount<TAccountOwner> &
            AccountSignerMeta<TAccountOwner>
        : TAccountOwner,
      TAccountConfig extends string
        ? ReadonlyAccount<TAccountConfig>
        : TAccountConfig,
      TAccountTraderState extends string
        ? WritableAccount<TAccountTraderState>
        : TAccountTraderState,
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
      TAccountSystemProgram extends string
        ? ReadonlyAccount<TAccountSystemProgram>
        : TAccountSystemProgram,
      ...TRemainingAccounts,
    ]
  >;

export type OpenPositionInstructionData = {
  discriminator: ReadonlyUint8Array;
  nonce: bigint;
  outcome: number;
  marginIn: bigint;
  leverageBps: number;
  price: bigint;
  priceTs: bigint;
  maxNotional: bigint;
  expiry: bigint;
};

export type OpenPositionInstructionDataArgs = {
  nonce: number | bigint;
  outcome: number;
  marginIn: number | bigint;
  leverageBps: number;
  price: number | bigint;
  priceTs: number | bigint;
  maxNotional: number | bigint;
  expiry: number | bigint;
};

export function getOpenPositionInstructionDataEncoder(): FixedSizeEncoder<OpenPositionInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["nonce", getU64Encoder()],
      ["outcome", getU8Encoder()],
      ["marginIn", getU64Encoder()],
      ["leverageBps", getU32Encoder()],
      ["price", getU64Encoder()],
      ["priceTs", getI64Encoder()],
      ["maxNotional", getU64Encoder()],
      ["expiry", getI64Encoder()],
    ]),
    (value) => ({ ...value, discriminator: OPEN_POSITION_DISCRIMINATOR }),
  );
}

export function getOpenPositionInstructionDataDecoder(): FixedSizeDecoder<OpenPositionInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["nonce", getU64Decoder()],
    ["outcome", getU8Decoder()],
    ["marginIn", getU64Decoder()],
    ["leverageBps", getU32Decoder()],
    ["price", getU64Decoder()],
    ["priceTs", getI64Decoder()],
    ["maxNotional", getU64Decoder()],
    ["expiry", getI64Decoder()],
  ]);
}

export function getOpenPositionInstructionDataCodec(): FixedSizeCodec<
  OpenPositionInstructionDataArgs,
  OpenPositionInstructionData
> {
  return combineCodec(
    getOpenPositionInstructionDataEncoder(),
    getOpenPositionInstructionDataDecoder(),
  );
}

export type OpenPositionAsyncInput<
  TAccountPayer extends InstructionSignerInput = InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountTraderState extends InstructionAccountInput = InstructionAccountInput,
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
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  payer: TAccountPayer;
  owner: TAccountOwner;
  config?: TAccountConfig;
  traderState?: TAccountTraderState;
  instructions?: TAccountInstructions;
  pool?: TAccountPool;
  market: TAccountMarket;
  position?: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  systemProgram?: TAccountSystemProgram;
  nonce: OpenPositionInstructionDataArgs["nonce"];
  outcome: OpenPositionInstructionDataArgs["outcome"];
  marginIn: OpenPositionInstructionDataArgs["marginIn"];
  leverageBps: OpenPositionInstructionDataArgs["leverageBps"];
  price: OpenPositionInstructionDataArgs["price"];
  priceTs: OpenPositionInstructionDataArgs["priceTs"];
  maxNotional: OpenPositionInstructionDataArgs["maxNotional"];
  expiry: OpenPositionInstructionDataArgs["expiry"];
};

export async function getOpenPositionInstructionAsync<
  TAccountPayer extends InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountTraderState extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: OpenPositionAsyncInput<
    TAccountPayer,
    TAccountOwner,
    TAccountConfig,
    TAccountTraderState,
    TAccountInstructions,
    TAccountPool,
    TAccountMarket,
    TAccountPosition,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountTokenProgram,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  OpenPositionInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTraderState,
      InstructionAccountInputAddress<TAccountTraderState>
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
    owner: { value: input.owner ?? null, isSigner: true, isWritable: false },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    traderState: {
      value: input.traderState ?? null,
      isSigner: false,
      isWritable: true,
    },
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
  if (!accounts.traderState.value) {
    accounts.traderState.value = await findTraderStatePda(
      {
        owner: getAddressFromResolvedInstructionAccount(
          "owner",
          accounts.owner.value,
        ),
      },
      { programAddress },
    );
  }
  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }
  if (!accounts.pool.value) {
    accounts.pool.value = await findPoolPda({ programAddress });
  }
  if (!accounts.position.value) {
    accounts.position.value = await findPositionPda(
      {
        owner: getAddressFromResolvedInstructionAccount(
          "owner",
          accounts.owner.value,
        ),
        market: getAddressFromResolvedInstructionAccount(
          "market",
          accounts.market.value,
        ),
        nonce: getNonNullResolvedInstructionInput("nonce", args.nonce),
      },
      { programAddress },
    );
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }
  if (!accounts.systemProgram.value) {
    accounts.systemProgram.value =
      "11111111111111111111111111111111" as Address<"11111111111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("payer", accounts.payer),
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("traderState", accounts.traderState),
      getAccountMeta("instructions", accounts.instructions),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getOpenPositionInstructionDataEncoder().encode(
      args as OpenPositionInstructionDataArgs,
    ),
    programAddress,
  } as OpenPositionInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTraderState,
      InstructionAccountInputAddress<TAccountTraderState>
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type OpenPositionInput<
  TAccountPayer extends InstructionSignerInput = InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountTraderState extends InstructionAccountInput = InstructionAccountInput,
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
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  payer: TAccountPayer;
  owner: TAccountOwner;
  config: TAccountConfig;
  traderState: TAccountTraderState;
  instructions?: TAccountInstructions;
  pool: TAccountPool;
  market: TAccountMarket;
  position: TAccountPosition;
  vault: TAccountVault;
  insuranceVault: TAccountInsuranceVault;
  usdcMint: TAccountUsdcMint;
  ownerUsdc: TAccountOwnerUsdc;
  tokenProgram?: TAccountTokenProgram;
  systemProgram?: TAccountSystemProgram;
  nonce: OpenPositionInstructionDataArgs["nonce"];
  outcome: OpenPositionInstructionDataArgs["outcome"];
  marginIn: OpenPositionInstructionDataArgs["marginIn"];
  leverageBps: OpenPositionInstructionDataArgs["leverageBps"];
  price: OpenPositionInstructionDataArgs["price"];
  priceTs: OpenPositionInstructionDataArgs["priceTs"];
  maxNotional: OpenPositionInstructionDataArgs["maxNotional"];
  expiry: OpenPositionInstructionDataArgs["expiry"];
};

export function getOpenPositionInstruction<
  TAccountPayer extends InstructionSignerInput,
  TAccountOwner extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountTraderState extends InstructionAccountInput,
  TAccountInstructions extends InstructionAccountInput,
  TAccountPool extends InstructionAccountInput,
  TAccountMarket extends InstructionAccountInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountVault extends InstructionAccountInput,
  TAccountInsuranceVault extends InstructionAccountInput,
  TAccountUsdcMint extends InstructionAccountInput,
  TAccountOwnerUsdc extends InstructionAccountInput,
  TAccountTokenProgram extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: OpenPositionInput<
    TAccountPayer,
    TAccountOwner,
    TAccountConfig,
    TAccountTraderState,
    TAccountInstructions,
    TAccountPool,
    TAccountMarket,
    TAccountPosition,
    TAccountVault,
    TAccountInsuranceVault,
    TAccountUsdcMint,
    TAccountOwnerUsdc,
    TAccountTokenProgram,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): OpenPositionInstruction<
  TProgramAddress,
  ResolvedInstructionAccountMeta<
    TAccountPayer,
    InstructionAccountInputAddress<TAccountPayer>
  >,
  ResolvedInstructionAccountMeta<
    TAccountOwner,
    InstructionAccountInputAddress<TAccountOwner>
  >,
  ResolvedInstructionAccountMeta<
    TAccountConfig,
    InstructionAccountInputAddress<TAccountConfig>
  >,
  ResolvedInstructionAccountMeta<
    TAccountTraderState,
    InstructionAccountInputAddress<TAccountTraderState>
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
    owner: { value: input.owner ?? null, isSigner: true, isWritable: false },
    config: { value: input.config ?? null, isSigner: false, isWritable: false },
    traderState: {
      value: input.traderState ?? null,
      isSigner: false,
      isWritable: true,
    },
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

  if (!accounts.instructions.value) {
    accounts.instructions.value =
      "Sysvar1nstructions1111111111111111111111111" as Address<"Sysvar1nstructions1111111111111111111111111">;
  }
  if (!accounts.tokenProgram.value) {
    accounts.tokenProgram.value =
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address<"TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA">;
  }
  if (!accounts.systemProgram.value) {
    accounts.systemProgram.value =
      "11111111111111111111111111111111" as Address<"11111111111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("payer", accounts.payer),
      getAccountMeta("owner", accounts.owner),
      getAccountMeta("config", accounts.config),
      getAccountMeta("traderState", accounts.traderState),
      getAccountMeta("instructions", accounts.instructions),
      getAccountMeta("pool", accounts.pool),
      getAccountMeta("market", accounts.market),
      getAccountMeta("position", accounts.position),
      getAccountMeta("vault", accounts.vault),
      getAccountMeta("insuranceVault", accounts.insuranceVault),
      getAccountMeta("usdcMint", accounts.usdcMint),
      getAccountMeta("ownerUsdc", accounts.ownerUsdc),
      getAccountMeta("tokenProgram", accounts.tokenProgram),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getOpenPositionInstructionDataEncoder().encode(
      args as OpenPositionInstructionDataArgs,
    ),
    programAddress,
  } as OpenPositionInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountOwner,
      InstructionAccountInputAddress<TAccountOwner>
    >,
    ResolvedInstructionAccountMeta<
      TAccountConfig,
      InstructionAccountInputAddress<TAccountConfig>
    >,
    ResolvedInstructionAccountMeta<
      TAccountTraderState,
      InstructionAccountInputAddress<TAccountTraderState>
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
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type ParsedOpenPositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    payer: TAccountMetas[0];
    owner: TAccountMetas[1];
    config: TAccountMetas[2];
    traderState: TAccountMetas[3];
    instructions: TAccountMetas[4];
    pool: TAccountMetas[5];
    market: TAccountMetas[6];
    position: TAccountMetas[7];
    vault: TAccountMetas[8];
    insuranceVault: TAccountMetas[9];
    usdcMint: TAccountMetas[10];
    ownerUsdc: TAccountMetas[11];
    tokenProgram: TAccountMetas[12];
    systemProgram: TAccountMetas[13];
  };
  data: OpenPositionInstructionData;
};

export function parseOpenPositionInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedOpenPositionInstruction<TProgram, TAccountMetas> {
  if (instruction.accounts.length < 14) {
    throw new SolanaError(
      SOLANA_ERROR__PROGRAM_CLIENTS__INSUFFICIENT_ACCOUNT_METAS,
      {
        actualAccountMetas: instruction.accounts.length,
        expectedAccountMetas: 14,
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
      owner: getNextAccount(),
      config: getNextAccount(),
      traderState: getNextAccount(),
      instructions: getNextAccount(),
      pool: getNextAccount(),
      market: getNextAccount(),
      position: getNextAccount(),
      vault: getNextAccount(),
      insuranceVault: getNextAccount(),
      usdcMint: getNextAccount(),
      ownerUsdc: getNextAccount(),
      tokenProgram: getNextAccount(),
      systemProgram: getNextAccount(),
    },
    data: getOpenPositionInstructionDataDecoder().decode(instruction.data),
  };
}
