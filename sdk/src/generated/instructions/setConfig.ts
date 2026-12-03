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
  type InstructionAccountInput,
  type InstructionAccountInputAddress,
  type InstructionSignerInput,
  type ResolvedInstructionAccount,
  type ResolvedInstructionAccountMeta,
} from "@solana/program-client-core";
import { findConfigPda } from "../pdas";
import { VAULT_PROGRAM_ADDRESS } from "../programs";
import {
  getConfigParamsDecoder,
  getConfigParamsEncoder,
  type ConfigParams,
  type ConfigParamsArgs,
} from "../types";

export const SET_CONFIG_DISCRIMINATOR: ReadonlyUint8Array = new Uint8Array([
  108, 158, 154, 175, 212, 98, 52, 66,
]);

export function getSetConfigDiscriminatorBytes(): ReadonlyUint8Array {
  return fixEncoderSize(getBytesEncoder(), 8).encode(SET_CONFIG_DISCRIMINATOR);
}

export type SetConfigInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountAdmin extends string | AccountMeta<string> = string,
  TAccountConfig extends string | AccountMeta<string> = string,
  TAccountTreasury extends string | AccountMeta<string> = string,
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
        ? WritableAccount<TAccountConfig>
        : TAccountConfig,
      TAccountTreasury extends string
        ? ReadonlyAccount<TAccountTreasury>
        : TAccountTreasury,
      ...TRemainingAccounts,
    ]
  >;

export type SetConfigInstructionData = {
  discriminator: ReadonlyUint8Array;
  params: ConfigParams;
};

export type SetConfigInstructionDataArgs = { params: ConfigParamsArgs };

export function getSetConfigInstructionDataEncoder(): FixedSizeEncoder<SetConfigInstructionDataArgs> {
  return transformEncoder(
    getStructEncoder([
      ["discriminator", fixEncoderSize(getBytesEncoder(), 8)],
      ["params", getConfigParamsEncoder()],
    ]),
    (value) => ({ ...value, discriminator: SET_CONFIG_DISCRIMINATOR }),
  );
}

export function getSetConfigInstructionDataDecoder(): FixedSizeDecoder<SetConfigInstructionData> {
  return getStructDecoder([
    ["discriminator", fixDecoderSize(getBytesDecoder(), 8)],
    ["params", getConfigParamsDecoder()],
  ]);
}

export function getSetConfigInstructionDataCodec(): FixedSizeCodec<
  SetConfigInstructionDataArgs,
  SetConfigInstructionData
> {
  return combineCodec(
    getSetConfigInstructionDataEncoder(),
    getSetConfigInstructionDataDecoder(),
  );
}

export type SetConfigAsyncInput<
  TAccountAdmin extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountTreasury extends InstructionAccountInput = InstructionAccountInput,
> = {
  admin: TAccountAdmin;
  config?: TAccountConfig;
  treasury: TAccountTreasury;
  params: SetConfigInstructionDataArgs["params"];
};

export async function getSetConfigInstructionAsync<
  TAccountAdmin extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountTreasury extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: SetConfigAsyncInput<TAccountAdmin, TAccountConfig, TAccountTreasury>,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): Promise<
  SetConfigInstruction<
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
      TAccountTreasury,
      InstructionAccountInputAddress<TAccountTreasury>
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
    config: { value: input.config ?? null, isSigner: false, isWritable: true },
    treasury: {
      value: input.treasury ?? null,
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

  return Object.freeze({
    accounts: [
      getAccountMeta("admin", accounts.admin),
      getAccountMeta("config", accounts.config),
      getAccountMeta("treasury", accounts.treasury),
    ],
    data: getSetConfigInstructionDataEncoder().encode(
      args as SetConfigInstructionDataArgs,
    ),
    programAddress,
  } as SetConfigInstruction<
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
      TAccountTreasury,
      InstructionAccountInputAddress<TAccountTreasury>
    >
  >);
}

export type SetConfigInput<
  TAccountAdmin extends InstructionSignerInput = InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput = InstructionAccountInput,
  TAccountTreasury extends InstructionAccountInput = InstructionAccountInput,
> = {
  admin: TAccountAdmin;
  config: TAccountConfig;
  treasury: TAccountTreasury;
  params: SetConfigInstructionDataArgs["params"];
};

export function getSetConfigInstruction<
  TAccountAdmin extends InstructionSignerInput,
  TAccountConfig extends InstructionAccountInput,
  TAccountTreasury extends InstructionAccountInput,
  TProgramAddress extends Address = typeof VAULT_PROGRAM_ADDRESS,
>(
  input: SetConfigInput<TAccountAdmin, TAccountConfig, TAccountTreasury>,
  config?: {
    programAddress?: TProgramAddress | { readonly address: TProgramAddress };
  },
): SetConfigInstruction<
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
    TAccountTreasury,
    InstructionAccountInputAddress<TAccountTreasury>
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
    config: { value: input.config ?? null, isSigner: false, isWritable: true },
    treasury: {
      value: input.treasury ?? null,
      isSigner: false,
      isWritable: false,
    },
  };
  const accounts = originalAccounts as Record<
    keyof typeof originalAccounts,
    ResolvedInstructionAccount
  >;

  const args = { ...input };

  return Object.freeze({
    accounts: [
      getAccountMeta("admin", accounts.admin),
      getAccountMeta("config", accounts.config),
      getAccountMeta("treasury", accounts.treasury),
    ],
    data: getSetConfigInstructionDataEncoder().encode(
      args as SetConfigInstructionDataArgs,
    ),
    programAddress,
  } as SetConfigInstruction<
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
      TAccountTreasury,
      InstructionAccountInputAddress<TAccountTreasury>
    >
  >);
}

export type ParsedSetConfigInstruction<
  TProgram extends string = typeof VAULT_PROGRAM_ADDRESS,
  TAccountMetas extends readonly AccountMeta[] = readonly AccountMeta[],
> = {
  programAddress: Address<TProgram>;
  accounts: {
    admin: TAccountMetas[0];
    config: TAccountMetas[1];
    treasury: TAccountMetas[2];
  };
  data: SetConfigInstructionData;
};

export function parseSetConfigInstruction<
  TProgram extends string,
  TAccountMetas extends readonly AccountMeta[],
>(
  instruction: Instruction<TProgram> &
    InstructionWithAccounts<TAccountMetas> &
    InstructionWithData<ReadonlyUint8Array>,
): ParsedSetConfigInstruction<TProgram, TAccountMetas> {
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
      admin: getNextAccount(),
      config: getNextAccount(),
      treasury: getNextAccount(),
    },
    data: getSetConfigInstructionDataDecoder().decode(instruction.data),
  };
}
