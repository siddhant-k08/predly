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
  type ReadonlyUint8Array,
  type WritableAccount,
  type WritableSignerAccount,
} from "@solana/kit";
import {
  getAccountMetaFactory,
  type InstructionAccountInput,
  type InstructionAccountInputAddress,
  type InstructionSignerInput,
  type ResolvedInstructionAccount,
  type ResolvedInstructionAccountMeta,
} from "@solana/program-client-core";
import { VAULT_PROGRAM_ADDRESS } from "../programs";

export const UPGRADE_POSITION_DISCRIMINATOR: ReadonlyUint8Array =
  new Uint8Array([73, 151, 183, 207, 213, 60, 254, 188]);

export function getUpgradePositionDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(
    UPGRADE_POSITION_DISCRIMINATOR,
  );
}

export type UpgradePositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountPayer extends string | AccountMeta<string> = string,
  TAccountPosition extends string | AccountMeta<string> = string,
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
      TAccountPosition extends string
        ? WritableAccount<TAccountPosition>
        : TAccountPosition,
      TAccountSystemProgram extends string
        ? ReadonlyAccount<TAccountSystemProgram>
        : TAccountSystemProgram,
      ...TRemainingAccounts,
    ]
  >;

export type UpgradePositionInstructionData = {
  discriminator: ReadonlyUint8Array;
};

export type UpgradePositionInstructionDataArgs = {};

export function getUpgradePositionInstructionDataEncoder(): FixedSizeEncoder<UpgradePositionInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([["discriminator", fixEncoderSize(getBytesEncoder(), 8)]]),
    (value) => ({ ...value, discriminator: UPGRADE_POSITION_DISCRIMINATOR }),
  );
}

export function getUpgradePositionInstructionDataDecoder(): FixedSizeDecoder<UpgradePositionInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
  ]);
}

export function getUpgradePositionInstructionDataCodec(): FixedSizeCodec<
  UpgradePositionInstructionDataArgs,
  UpgradePositionInstructionData
> {
  return combineCodec(
    getUpgradePositionInstructionDataEncoder(),
    getUpgradePositionInstructionDataDecoder(),
  );
}

export type UpgradePositionInput<
  TAccountPayer extends InstructionSignerInput = InstructionSignerInput,
  TAccountPosition extends InstructionAccountInput = InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput =
    InstructionAccountInput,
> = {
  payer: TAccountPayer;
  position: TAccountPosition;
  systemProgram?: TAccountSystemProgram;
};

export function getUpgradePositionInstruction<
  TAccountPayer extends InstructionSignerInput,
  TAccountPosition extends InstructionAccountInput,
  TAccountSystemProgram extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: UpgradePositionInput<
    TAccountPayer,
    TAccountPosition,
    TAccountSystemProgram
  >,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): UpgradePositionInstruction<
  TProgramAddress,
  ResolvedInstructionAccountMeta<
    TAccountPayer,
    InstructionAccountInputAddress<TAccountPayer>
  >,
  ResolvedInstructionAccountMeta<
    TAccountPosition,
    InstructionAccountInputAddress<TAccountPosition>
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
    position: {
      value: input.position ?? null,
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

  if (!accounts.systemProgram.value) {
    accounts.systemProgram.value =
      "11111111111111111111111111111111" as Address<"11111111111111111111111111111111">;
  }

  return Object.freeze({
    accounts: [
      getAccountMeta("payer", accounts.payer),
      getAccountMeta("position", accounts.position),
      getAccountMeta("systemProgram", accounts.systemProgram),
    ],
    data: getUpgradePositionInstructionDataEncoder().encode({}),
    programAddress,
  } as UpgradePositionInstruction<
    TProgramAddress,
    ResolvedInstructionAccountMeta<
      TAccountPayer,
      InstructionAccountInputAddress<TAccountPayer>
    >,
    ResolvedInstructionAccountMeta<
      TAccountPosition,
      InstructionAccountInputAddress<TAccountPosition>
    >,
    ResolvedInstructionAccountMeta<
      TAccountSystemProgram,
      InstructionAccountInputAddress<TAccountSystemProgram>
    >
  >);
}

export type ParsedUpgradePositionInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    payer: TAccountMetas[0];
    position: TAccountMetas[1];
    systemProgram: TAccountMetas[2];
  };
  data: UpgradePositionInstructionData;
};

export function parseUpgradePositionInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedUpgradePositionInstruction<TProgram, TAccountMetas> {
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
      payer: getNextAccount(),
      position: getNextAccount(),
      systemProgram: getNextAccount(),
    },
    data: getUpgradePositionInstructionDataDecoder().decode(instruction.data),
  };
}
