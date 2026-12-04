import {
  assertIsInstructionWithAccounts,
  containsBytes,
  extendClient,
  fixEncoderSize,
  getBytesEncoder,
  SOLANA_ERROR__PROGRAM_CLIENTS__FAILED_TO_IDENTIFY_ACCOUNT,
  SOLANA_ERROR__PROGRAM_CLIENTS__FAILED_TO_IDENTIFY_INSTRUCTION,
  SOLANA_ERROR__PROGRAM_CLIENTS__UNRECOGNIZED_INSTRUCTION_TYPE,
  SolanaError,
  type Address,
  type ClientWithPayer,
  type ClientWithRpc,
  type ClientWithTransactionPlanning,
  type ClientWithTransactionSending,
  type ExtendedClient,
  type GetAccountInfoApi,
  type GetMultipleAccountsApi,
  type HasAddress,
  type Instruction,
  type InstructionWithData,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  addSelfFetchFunctions,
  addSelfPlanAndSendFunctions,
  type SelfFetchFunctions,
  type SelfPlanAndSendFunctions,
} from "@solana/program-client-core";
import {
  getConfigCodec,
  getFaucetClaimCodec,
  getMarketCodec,
  getMarketRiskCodec,
  getPoolCodec,
  getPositionCodec,
  getTraderStateCodec,
  type Config,
  type ConfigArgs,
  type FaucetClaim,
  type FaucetClaimArgs,
  type Market,
  type MarketArgs,
  type MarketRisk,
  type MarketRiskArgs,
  type Pool,
  type PoolArgs,
  type Position,
  type PositionArgs,
  type TraderState,
  type TraderStateArgs,
} from "../accounts";
import {
  getAddMarginInstructionAsync,
  getAdminMintInstructionAsync,
  getCloseMarketInstructionAsync,
  getClosePositionInstructionAsync,
  getCollectProtocolFeesInstructionAsync,
  getCreateMarketInstructionAsync,
  getDeleveragePositionInstructionAsync,
  getFaucetInstructionAsync,
  getFreezeClosingSnapshotInstructionAsync,
  getInitializeInstructionAsync,
  getLiquidateInstructionAsync,
  getLpDepositInstructionAsync,
  getLpWithdrawInstructionAsync,
  getMoveReduceOnlyInstructionAsync,
  getOpenPositionInstructionAsync,
  getProcessClosingInstructionAsync,
  getPushSnapshotInstructionAsync,
  getReducePositionInstructionAsync,
  getResizeConfigInstructionAsync,
  getResizePoolInstructionAsync,
  getResolveMarketInstructionAsync,
  getSetBorrowCurveInstructionAsync,
  getSetConfigInstructionAsync,
  getSetKeeperRewardInstructionAsync,
  getSetMarketTierInstructionAsync,
  getSetPausedInstructionAsync,
  getSetRiskTierInstructionAsync,
  getSettlePositionInstructionAsync,
  getUpgradePositionInstruction,
  parseAddMarginInstruction,
  parseAdminMintInstruction,
  parseCloseMarketInstruction,
  parseClosePositionInstruction,
  parseCollectProtocolFeesInstruction,
  parseCreateMarketInstruction,
  parseDeleveragePositionInstruction,
  parseFaucetInstruction,
  parseFreezeClosingSnapshotInstruction,
  parseInitializeInstruction,
  parseLiquidateInstruction,
  parseLpDepositInstruction,
  parseLpWithdrawInstruction,
  parseMoveReduceOnlyInstruction,
  parseOpenPositionInstruction,
  parseProcessClosingInstruction,
  parsePushSnapshotInstruction,
  parseReducePositionInstruction,
  parseResizeConfigInstruction,
  parseResizePoolInstruction,
  parseResolveMarketInstruction,
  parseSetBorrowCurveInstruction,
  parseSetConfigInstruction,
  parseSetKeeperRewardInstruction,
  parseSetMarketTierInstruction,
  parseSetPausedInstruction,
  parseSetRiskTierInstruction,
  parseSettlePositionInstruction,
  parseUpgradePositionInstruction,
  type AddMarginAsyncInput,
  type AdminMintAsyncInput,
  type CloseMarketAsyncInput,
  type ClosePositionAsyncInput,
  type CollectProtocolFeesAsyncInput,
  type CreateMarketAsyncInput,
  type DeleveragePositionAsyncInput,
  type FaucetAsyncInput,
  type FreezeClosingSnapshotAsyncInput,
  type InitializeAsyncInput,
  type LiquidateAsyncInput,
  type LpDepositAsyncInput,
  type LpWithdrawAsyncInput,
  type MoveReduceOnlyAsyncInput,
  type OpenPositionAsyncInput,
  type ParsedAddMarginInstruction,
  type ParsedAdminMintInstruction,
  type ParsedCloseMarketInstruction,
  type ParsedClosePositionInstruction,
  type ParsedCollectProtocolFeesInstruction,
  type ParsedCreateMarketInstruction,
  type ParsedDeleveragePositionInstruction,
  type ParsedFaucetInstruction,
  type ParsedFreezeClosingSnapshotInstruction,
  type ParsedInitializeInstruction,
  type ParsedLiquidateInstruction,
  type ParsedLpDepositInstruction,
  type ParsedLpWithdrawInstruction,
  type ParsedMoveReduceOnlyInstruction,
  type ParsedOpenPositionInstruction,
  type ParsedProcessClosingInstruction,
  type ParsedPushSnapshotInstruction,
  type ParsedReducePositionInstruction,
  type ParsedResizeConfigInstruction,
  type ParsedResizePoolInstruction,
  type ParsedResolveMarketInstruction,
  type ParsedSetBorrowCurveInstruction,
  type ParsedSetConfigInstruction,
  type ParsedSetKeeperRewardInstruction,
  type ParsedSetMarketTierInstruction,
  type ParsedSetPausedInstruction,
  type ParsedSetRiskTierInstruction,
  type ParsedSettlePositionInstruction,
  type ParsedUpgradePositionInstruction,
  type ProcessClosingAsyncInput,
  type PushSnapshotAsyncInput,
  type ReducePositionAsyncInput,
  type ResizeConfigAsyncInput,
  type ResizePoolAsyncInput,
  type ResolveMarketAsyncInput,
  type SetBorrowCurveAsyncInput,
  type SetConfigAsyncInput,
  type SetKeeperRewardAsyncInput,
  type SetMarketTierAsyncInput,
  type SetPausedAsyncInput,
  type SetRiskTierAsyncInput,
  type SettlePositionAsyncInput,
  type UpgradePositionInput,
} from "../instructions";
import {
  findClaimPda,
  findConfigPda,
  findInsuranceVaultPda,
  findLpMintPda,
  findMarketPda,
  findMarketRiskPda,
  findMintAuthorityPda,
  findPoolPda,
  findPositionPda,
  findTraderStatePda,
  findVaultPda,
} from "../pdas";

export const VAULT_PROGRAM_ADDRESS =
  "K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni" as Address<"K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni">;

export enum VaultAccount {
  Config,
  FaucetClaim,
  Market,
  MarketRisk,
  Pool,
  Position,
  TraderState,
}

export function identifyVaultAccount(
  account: { data: ReadonlyUint8Array } | ReadonlyUint8Array,
): VaultAccount {
  const data = "data" in account ? account.data : account;
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([155, 12, 170, 224, 30, 250, 204, 130]),
      ),
      0,
    )
  ) {
    return VaultAccount.Config;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([88, 39, 189, 221, 15, 215, 24, 248]),
      ),
      0,
    )
  ) {
    return VaultAccount.FaucetClaim;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([219, 190, 213, 55, 0, 227, 198, 154]),
      ),
      0,
    )
  ) {
    return VaultAccount.Market;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([239, 210, 123, 246, 232, 219, 139, 238]),
      ),
      0,
    )
  ) {
    return VaultAccount.MarketRisk;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([241, 154, 109, 4, 17, 177, 109, 188]),
      ),
      0,
    )
  ) {
    return VaultAccount.Pool;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([170, 188, 143, 228, 122, 64, 247, 208]),
      ),
      0,
    )
  ) {
    return VaultAccount.Position;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([124, 33, 101, 17, 158, 79, 26, 140]),
      ),
      0,
    )
  ) {
    return VaultAccount.TraderState;
  }
  throw new SolanaError(
    SOLANA_ERROR__PROGRAM_CLIENTS__FAILED_TO_IDENTIFY_ACCOUNT,
    { accountData: data, programName: "vault" },
  );
}

export enum VaultEvent {
  ClosingProcessed,
  ClosingSnapshotFrozen,
  ConfigUpdated,
  FaucetMinted,
  InsuranceDrawn,
  KeeperRewarded,
  LpDeposited,
  LpWithdrawn,
  MarginAdded,
  MarketClosed,
  MarketCreated,
  MarketResolved,
  MarketSettled,
  MarketTierSet,
  PausedSet,
  PositionClosed,
  PositionDeleveraged,
  PositionLiquidated,
  PositionOpened,
  PositionReduced,
  PositionSettled,
  ProtocolFeesCollected,
  ReduceOnlyMoved,
  RiskTierSet,
  SnapshotPushed,
}

export function identifyVaultEvent(
  event: { data: ReadonlyUint8Array } | ReadonlyUint8Array,
): VaultEvent {
  const data = "data" in event ? event.data : event;
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([157, 2, 47, 250, 245, 41, 62, 168]),
      ),
      0,
    )
  ) {
    return VaultEvent.ClosingProcessed;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([39, 1, 116, 227, 223, 187, 91, 95]),
      ),
      0,
    )
  ) {
    return VaultEvent.ClosingSnapshotFrozen;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([40, 241, 230, 122, 11, 19, 198, 194]),
      ),
      0,
    )
  ) {
    return VaultEvent.ConfigUpdated;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([228, 230, 157, 243, 15, 10, 221, 100]),
      ),
      0,
    )
  ) {
    return VaultEvent.FaucetMinted;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([247, 66, 11, 63, 111, 58, 96, 84]),
      ),
      0,
    )
  ) {
    return VaultEvent.InsuranceDrawn;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([90, 33, 161, 53, 189, 69, 8, 10]),
      ),
      0,
    )
  ) {
    return VaultEvent.KeeperRewarded;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([85, 211, 184, 159, 176, 224, 28, 72]),
      ),
      0,
    )
  ) {
    return VaultEvent.LpDeposited;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([188, 10, 43, 60, 223, 238, 51, 153]),
      ),
      0,
    )
  ) {
    return VaultEvent.LpWithdrawn;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([121, 187, 28, 95, 195, 171, 37, 8]),
      ),
      0,
    )
  ) {
    return VaultEvent.MarginAdded;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([86, 91, 119, 43, 94, 0, 217, 113]),
      ),
      0,
    )
  ) {
    return VaultEvent.MarketClosed;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([88, 184, 130, 231, 226, 84, 6, 58]),
      ),
      0,
    )
  ) {
    return VaultEvent.MarketCreated;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([89, 67, 230, 95, 143, 106, 199, 202]),
      ),
      0,
    )
  ) {
    return VaultEvent.MarketResolved;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([237, 212, 22, 175, 201, 117, 215, 99]),
      ),
      0,
    )
  ) {
    return VaultEvent.MarketSettled;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([60, 198, 136, 179, 201, 58, 147, 176]),
      ),
      0,
    )
  ) {
    return VaultEvent.MarketTierSet;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([171, 125, 127, 156, 233, 81, 68, 66]),
      ),
      0,
    )
  ) {
    return VaultEvent.PausedSet;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([157, 163, 227, 228, 13, 97, 138, 121]),
      ),
      0,
    )
  ) {
    return VaultEvent.PositionClosed;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([108, 14, 146, 114, 186, 45, 241, 84]),
      ),
      0,
    )
  ) {
    return VaultEvent.PositionDeleveraged;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([40, 107, 90, 214, 96, 30, 61, 128]),
      ),
      0,
    )
  ) {
    return VaultEvent.PositionLiquidated;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([237, 175, 243, 230, 147, 117, 101, 121]),
      ),
      0,
    )
  ) {
    return VaultEvent.PositionOpened;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([251, 198, 158, 1, 128, 208, 153, 2]),
      ),
      0,
    )
  ) {
    return VaultEvent.PositionReduced;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([75, 100, 92, 189, 245, 116, 252, 221]),
      ),
      0,
    )
  ) {
    return VaultEvent.PositionSettled;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([165, 34, 125, 155, 15, 86, 99, 191]),
      ),
      0,
    )
  ) {
    return VaultEvent.ProtocolFeesCollected;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([211, 130, 214, 12, 92, 130, 127, 133]),
      ),
      0,
    )
  ) {
    return VaultEvent.ReduceOnlyMoved;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([254, 237, 146, 201, 161, 231, 131, 204]),
      ),
      0,
    )
  ) {
    return VaultEvent.RiskTierSet;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([21, 197, 90, 39, 248, 244, 147, 247]),
      ),
      0,
    )
  ) {
    return VaultEvent.SnapshotPushed;
  }
  throw new Error(
    "The provided event could not be identified as a vault event.",
  );
}

export enum VaultInstruction {
  AddMargin,
  AdminMint,
  CloseMarket,
  ClosePosition,
  CollectProtocolFees,
  CreateMarket,
  DeleveragePosition,
  Faucet,
  FreezeClosingSnapshot,
  Initialize,
  Liquidate,
  LpDeposit,
  LpWithdraw,
  MoveReduceOnly,
  OpenPosition,
  ProcessClosing,
  PushSnapshot,
  ReducePosition,
  ResizeConfig,
  ResizePool,
  ResolveMarket,
  SetBorrowCurve,
  SetConfig,
  SetKeeperReward,
  SetMarketTier,
  SetPaused,
  SetRiskTier,
  SettlePosition,
  UpgradePosition,
}

export function identifyVaultInstruction(
  instruction: { data: ReadonlyUint8Array } | ReadonlyUint8Array,
): VaultInstruction {
  const data = "data" in instruction ? instruction.data : instruction;
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([211, 238, 238, 90, 223, 228, 228, 76]),
      ),
      0,
    )
  ) {
    return VaultInstruction.AddMargin;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([137, 144, 88, 222, 36, 159, 250, 217]),
      ),
      0,
    )
  ) {
    return VaultInstruction.AdminMint;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([88, 154, 248, 186, 48, 14, 123, 244]),
      ),
      0,
    )
  ) {
    return VaultInstruction.CloseMarket;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([123, 134, 81, 0, 49, 68, 98, 98]),
      ),
      0,
    )
  ) {
    return VaultInstruction.ClosePosition;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([22, 67, 23, 98, 150, 178, 70, 220]),
      ),
      0,
    )
  ) {
    return VaultInstruction.CollectProtocolFees;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([103, 226, 97, 235, 200, 188, 251, 254]),
      ),
      0,
    )
  ) {
    return VaultInstruction.CreateMarket;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([163, 20, 150, 243, 108, 58, 202, 73]),
      ),
      0,
    )
  ) {
    return VaultInstruction.DeleveragePosition;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([0, 98, 59, 30, 144, 142, 113, 12]),
      ),
      0,
    )
  ) {
    return VaultInstruction.Faucet;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([72, 200, 132, 169, 152, 42, 183, 182]),
      ),
      0,
    )
  ) {
    return VaultInstruction.FreezeClosingSnapshot;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([175, 175, 109, 31, 13, 152, 155, 237]),
      ),
      0,
    )
  ) {
    return VaultInstruction.Initialize;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([223, 179, 226, 125, 48, 46, 39, 74]),
      ),
      0,
    )
  ) {
    return VaultInstruction.Liquidate;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([27, 77, 210, 69, 12, 43, 148, 16]),
      ),
      0,
    )
  ) {
    return VaultInstruction.LpDeposit;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([205, 206, 130, 170, 173, 51, 11, 169]),
      ),
      0,
    )
  ) {
    return VaultInstruction.LpWithdraw;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([190, 69, 14, 60, 227, 29, 103, 172]),
      ),
      0,
    )
  ) {
    return VaultInstruction.MoveReduceOnly;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([135, 128, 47, 77, 15, 152, 240, 49]),
      ),
      0,
    )
  ) {
    return VaultInstruction.OpenPosition;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([22, 11, 244, 212, 207, 43, 188, 53]),
      ),
      0,
    )
  ) {
    return VaultInstruction.ProcessClosing;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([118, 133, 19, 172, 49, 125, 161, 183]),
      ),
      0,
    )
  ) {
    return VaultInstruction.PushSnapshot;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([96, 202, 33, 80, 24, 197, 33, 77]),
      ),
      0,
    )
  ) {
    return VaultInstruction.ReducePosition;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([198, 164, 124, 15, 186, 11, 212, 150]),
      ),
      0,
    )
  ) {
    return VaultInstruction.ResizeConfig;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([117, 208, 4, 157, 100, 64, 60, 19]),
      ),
      0,
    )
  ) {
    return VaultInstruction.ResizePool;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([155, 23, 80, 173, 46, 74, 23, 239]),
      ),
      0,
    )
  ) {
    return VaultInstruction.ResolveMarket;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([220, 83, 139, 48, 225, 106, 21, 82]),
      ),
      0,
    )
  ) {
    return VaultInstruction.SetBorrowCurve;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([108, 158, 154, 175, 212, 98, 52, 66]),
      ),
      0,
    )
  ) {
    return VaultInstruction.SetConfig;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([72, 2, 226, 109, 200, 82, 237, 9]),
      ),
      0,
    )
  ) {
    return VaultInstruction.SetKeeperReward;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([166, 75, 215, 167, 240, 185, 15, 114]),
      ),
      0,
    )
  ) {
    return VaultInstruction.SetMarketTier;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([91, 60, 125, 192, 176, 225, 166, 218]),
      ),
      0,
    )
  ) {
    return VaultInstruction.SetPaused;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([13, 188, 127, 27, 34, 185, 177, 202]),
      ),
      0,
    )
  ) {
    return VaultInstruction.SetRiskTier;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([33, 156, 74, 218, 215, 42, 112, 175]),
      ),
      0,
    )
  ) {
    return VaultInstruction.SettlePosition;
  }
  if (
    containsBytes(
      data,
      fixEncoderSize(getBytesEncoder(), 8).encode(
        new Uint8Array([73, 151, 183, 207, 213, 60, 254, 188]),
      ),
      0,
    )
  ) {
    return VaultInstruction.UpgradePosition;
  }
  throw new SolanaError(
    SOLANA_ERROR__PROGRAM_CLIENTS__FAILED_TO_IDENTIFY_INSTRUCTION,
    { instructionData: data, programName: "vault" },
  );
}

export type ParsedVaultInstruction<
  TProgram extends string = "K2VByFhCm6LFrGJaTYMiSvancyq4ZvwMERftKaFjYni",
> =
  | ({
      instructionType: VaultInstruction.AddMargin;
    } & ParsedAddMarginInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.AdminMint;
    } & ParsedAdminMintInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.CloseMarket;
    } & ParsedCloseMarketInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.ClosePosition;
    } & ParsedClosePositionInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.CollectProtocolFees;
    } & ParsedCollectProtocolFeesInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.CreateMarket;
    } & ParsedCreateMarketInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.DeleveragePosition;
    } & ParsedDeleveragePositionInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.Faucet;
    } & ParsedFaucetInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.FreezeClosingSnapshot;
    } & ParsedFreezeClosingSnapshotInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.Initialize;
    } & ParsedInitializeInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.Liquidate;
    } & ParsedLiquidateInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.LpDeposit;
    } & ParsedLpDepositInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.LpWithdraw;
    } & ParsedLpWithdrawInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.MoveReduceOnly;
    } & ParsedMoveReduceOnlyInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.OpenPosition;
    } & ParsedOpenPositionInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.ProcessClosing;
    } & ParsedProcessClosingInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.PushSnapshot;
    } & ParsedPushSnapshotInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.ReducePosition;
    } & ParsedReducePositionInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.ResizeConfig;
    } & ParsedResizeConfigInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.ResizePool;
    } & ParsedResizePoolInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.ResolveMarket;
    } & ParsedResolveMarketInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.SetBorrowCurve;
    } & ParsedSetBorrowCurveInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.SetConfig;
    } & ParsedSetConfigInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.SetKeeperReward;
    } & ParsedSetKeeperRewardInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.SetMarketTier;
    } & ParsedSetMarketTierInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.SetPaused;
    } & ParsedSetPausedInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.SetRiskTier;
    } & ParsedSetRiskTierInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.SettlePosition;
    } & ParsedSettlePositionInstruction<TProgram>)
  | ({
      instructionType: VaultInstruction.UpgradePosition;
    } & ParsedUpgradePositionInstruction<TProgram>);

export function parseVaultInstruction<TProgram extends string>(
  instruction: Instruction<TProgram> & InstructionWithData<ReadonlyUint8Array>,
): ParsedVaultInstruction<TProgram> {
  const instructionType = identifyVaultInstruction(instruction);
  switch (instructionType) {
    case VaultInstruction.AddMargin: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.AddMargin,
        ...parseAddMarginInstruction(instruction),
      };
    }
    case VaultInstruction.AdminMint: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.AdminMint,
        ...parseAdminMintInstruction(instruction),
      };
    }
    case VaultInstruction.CloseMarket: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.CloseMarket,
        ...parseCloseMarketInstruction(instruction),
      };
    }
    case VaultInstruction.ClosePosition: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.ClosePosition,
        ...parseClosePositionInstruction(instruction),
      };
    }
    case VaultInstruction.CollectProtocolFees: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.CollectProtocolFees,
        ...parseCollectProtocolFeesInstruction(instruction),
      };
    }
    case VaultInstruction.CreateMarket: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.CreateMarket,
        ...parseCreateMarketInstruction(instruction),
      };
    }
    case VaultInstruction.DeleveragePosition: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.DeleveragePosition,
        ...parseDeleveragePositionInstruction(instruction),
      };
    }
    case VaultInstruction.Faucet: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.Faucet,
        ...parseFaucetInstruction(instruction),
      };
    }
    case VaultInstruction.FreezeClosingSnapshot: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.FreezeClosingSnapshot,
        ...parseFreezeClosingSnapshotInstruction(instruction),
      };
    }
    case VaultInstruction.Initialize: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.Initialize,
        ...parseInitializeInstruction(instruction),
      };
    }
    case VaultInstruction.Liquidate: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.Liquidate,
        ...parseLiquidateInstruction(instruction),
      };
    }
    case VaultInstruction.LpDeposit: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.LpDeposit,
        ...parseLpDepositInstruction(instruction),
      };
    }
    case VaultInstruction.LpWithdraw: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.LpWithdraw,
        ...parseLpWithdrawInstruction(instruction),
      };
    }
    case VaultInstruction.MoveReduceOnly: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.MoveReduceOnly,
        ...parseMoveReduceOnlyInstruction(instruction),
      };
    }
    case VaultInstruction.OpenPosition: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.OpenPosition,
        ...parseOpenPositionInstruction(instruction),
      };
    }
    case VaultInstruction.ProcessClosing: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.ProcessClosing,
        ...parseProcessClosingInstruction(instruction),
      };
    }
    case VaultInstruction.PushSnapshot: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.PushSnapshot,
        ...parsePushSnapshotInstruction(instruction),
      };
    }
    case VaultInstruction.ReducePosition: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.ReducePosition,
        ...parseReducePositionInstruction(instruction),
      };
    }
    case VaultInstruction.ResizeConfig: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.ResizeConfig,
        ...parseResizeConfigInstruction(instruction),
      };
    }
    case VaultInstruction.ResizePool: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.ResizePool,
        ...parseResizePoolInstruction(instruction),
      };
    }
    case VaultInstruction.ResolveMarket: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.ResolveMarket,
        ...parseResolveMarketInstruction(instruction),
      };
    }
    case VaultInstruction.SetBorrowCurve: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.SetBorrowCurve,
        ...parseSetBorrowCurveInstruction(instruction),
      };
    }
    case VaultInstruction.SetConfig: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.SetConfig,
        ...parseSetConfigInstruction(instruction),
      };
    }
    case VaultInstruction.SetKeeperReward: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.SetKeeperReward,
        ...parseSetKeeperRewardInstruction(instruction),
      };
    }
    case VaultInstruction.SetMarketTier: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.SetMarketTier,
        ...parseSetMarketTierInstruction(instruction),
      };
    }
    case VaultInstruction.SetPaused: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.SetPaused,
        ...parseSetPausedInstruction(instruction),
      };
    }
    case VaultInstruction.SetRiskTier: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.SetRiskTier,
        ...parseSetRiskTierInstruction(instruction),
      };
    }
    case VaultInstruction.SettlePosition: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.SettlePosition,
        ...parseSettlePositionInstruction(instruction),
      };
    }
    case VaultInstruction.UpgradePosition: {
      assertIsInstructionWithAccounts(instruction);
      return {
        instructionType: VaultInstruction.UpgradePosition,
        ...parseUpgradePositionInstruction(instruction),
      };
    }
    default:
      throw new SolanaError(
        SOLANA_ERROR__PROGRAM_CLIENTS__UNRECOGNIZED_INSTRUCTION_TYPE,
        { instructionType: instructionType as string, programName: "vault" },
      );
  }
}

export type VaultPlugin = {
  accounts: VaultPluginAccounts;
  instructions: VaultPluginInstructions;
  pdas: VaultPluginPdas;
  identifyAccount: typeof identifyVaultAccount;
  identifyInstruction: typeof identifyVaultInstruction;
  parseInstruction: typeof parseVaultInstruction;
};

export type VaultPluginAccounts = {
  config: ReturnType<typeof getConfigCodec> &
    SelfFetchFunctions<ConfigArgs, Config>;
  faucetClaim: ReturnType<typeof getFaucetClaimCodec> &
    SelfFetchFunctions<FaucetClaimArgs, FaucetClaim>;
  market: ReturnType<typeof getMarketCodec> &
    SelfFetchFunctions<MarketArgs, Market>;
  marketRisk: ReturnType<typeof getMarketRiskCodec> &
    SelfFetchFunctions<MarketRiskArgs, MarketRisk>;
  pool: ReturnType<typeof getPoolCodec> & SelfFetchFunctions<PoolArgs, Pool>;
  position: ReturnType<typeof getPositionCodec> &
    SelfFetchFunctions<PositionArgs, Position>;
  traderState: ReturnType<typeof getTraderStateCodec> &
    SelfFetchFunctions<TraderStateArgs, TraderState>;
};

export type VaultPluginInstructions = {
  addMargin: (
    input: AddMarginAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getAddMarginInstructionAsync> &
    SelfPlanAndSendFunctions;
  adminMint: (
    input: AdminMintAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getAdminMintInstructionAsync> &
    SelfPlanAndSendFunctions;
  closeMarket: (
    input: CloseMarketAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getCloseMarketInstructionAsync> &
    SelfPlanAndSendFunctions;
  closePosition: (
    input: ClosePositionAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getClosePositionInstructionAsync> &
    SelfPlanAndSendFunctions;
  collectProtocolFees: (
    input: CollectProtocolFeesAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getCollectProtocolFeesInstructionAsync> &
    SelfPlanAndSendFunctions;
  createMarket: (
    input: CreateMarketAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getCreateMarketInstructionAsync> &
    SelfPlanAndSendFunctions;
  deleveragePosition: (
    input: DeleveragePositionAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getDeleveragePositionInstructionAsync> &
    SelfPlanAndSendFunctions;
  faucet: (
    input: MakeOptional<FaucetAsyncInput, "payer">,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getFaucetInstructionAsync> & SelfPlanAndSendFunctions;
  freezeClosingSnapshot: (
    input: FreezeClosingSnapshotAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getFreezeClosingSnapshotInstructionAsync> &
    SelfPlanAndSendFunctions;
  initialize: (
    input: InitializeAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getInitializeInstructionAsync> &
    SelfPlanAndSendFunctions;
  liquidate: (
    input: LiquidateAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getLiquidateInstructionAsync> &
    SelfPlanAndSendFunctions;
  lpDeposit: (
    input: MakeOptional<LpDepositAsyncInput, "payer">,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getLpDepositInstructionAsync> &
    SelfPlanAndSendFunctions;
  lpWithdraw: (
    input: LpWithdrawAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getLpWithdrawInstructionAsync> &
    SelfPlanAndSendFunctions;
  moveReduceOnly: (
    input: MoveReduceOnlyAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getMoveReduceOnlyInstructionAsync> &
    SelfPlanAndSendFunctions;
  openPosition: (
    input: MakeOptional<OpenPositionAsyncInput, "payer">,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getOpenPositionInstructionAsync> &
    SelfPlanAndSendFunctions;
  processClosing: (
    input: ProcessClosingAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getProcessClosingInstructionAsync> &
    SelfPlanAndSendFunctions;
  pushSnapshot: (
    input: PushSnapshotAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getPushSnapshotInstructionAsync> &
    SelfPlanAndSendFunctions;
  reducePosition: (
    input: ReducePositionAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getReducePositionInstructionAsync> &
    SelfPlanAndSendFunctions;
  resizeConfig: (
    input: ResizeConfigAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getResizeConfigInstructionAsync> &
    SelfPlanAndSendFunctions;
  resizePool: (
    input: ResizePoolAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getResizePoolInstructionAsync> &
    SelfPlanAndSendFunctions;
  resolveMarket: (
    input: ResolveMarketAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getResolveMarketInstructionAsync> &
    SelfPlanAndSendFunctions;
  setBorrowCurve: (
    input: SetBorrowCurveAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getSetBorrowCurveInstructionAsync> &
    SelfPlanAndSendFunctions;
  setConfig: (
    input: SetConfigAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getSetConfigInstructionAsync> &
    SelfPlanAndSendFunctions;
  setKeeperReward: (
    input: SetKeeperRewardAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getSetKeeperRewardInstructionAsync> &
    SelfPlanAndSendFunctions;
  setMarketTier: (
    input: SetMarketTierAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getSetMarketTierInstructionAsync> &
    SelfPlanAndSendFunctions;
  setPaused: (
    input: SetPausedAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getSetPausedInstructionAsync> &
    SelfPlanAndSendFunctions;
  setRiskTier: (
    input: SetRiskTierAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getSetRiskTierInstructionAsync> &
    SelfPlanAndSendFunctions;
  settlePosition: (
    input: SettlePositionAsyncInput,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getSettlePositionInstructionAsync> &
    SelfPlanAndSendFunctions;
  upgradePosition: (
    input: MakeOptional<UpgradePositionInput, "payer">,
    config?: { programAddress?: Address | HasAddress },
  ) => ReturnType<typeof getUpgradePositionInstruction> &
    SelfPlanAndSendFunctions;
};

export type VaultPluginPdas = {
  config: typeof findConfigPda;
  pool: typeof findPoolPda;
  mintAuthority: typeof findMintAuthorityPda;
  market: typeof findMarketPda;
  marketRisk: typeof findMarketRiskPda;
  claim: typeof findClaimPda;
  vault: typeof findVaultPda;
  insuranceVault: typeof findInsuranceVaultPda;
  lpMint: typeof findLpMintPda;
  traderState: typeof findTraderStatePda;
  position: typeof findPositionPda;
};

export type VaultPluginRequirements = ClientWithRpc<
  GetAccountInfoApi & GetMultipleAccountsApi
> &
  ClientWithPayer &
  ClientWithTransactionPlanning &
  ClientWithTransactionSending;

export function vaultProgram(
  config: { programAddress?: Address | HasAddress } = {},
) {
  return <T extends VaultPluginRequirements>(
    client: T,
  ): ExtendedClient<T, { vault: VaultPlugin }> => {
    return extendClient(client, {
      vault: <VaultPlugin>{
        accounts: {
          config: addSelfFetchFunctions(client, getConfigCodec()),
          faucetClaim: addSelfFetchFunctions(client, getFaucetClaimCodec()),
          market: addSelfFetchFunctions(client, getMarketCodec()),
          marketRisk: addSelfFetchFunctions(client, getMarketRiskCodec()),
          pool: addSelfFetchFunctions(client, getPoolCodec()),
          position: addSelfFetchFunctions(client, getPositionCodec()),
          traderState: addSelfFetchFunctions(client, getTraderStateCodec()),
        },
        instructions: {
          addMargin: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getAddMarginInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          adminMint: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getAdminMintInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          closeMarket: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getCloseMarketInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          closePosition: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getClosePositionInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          collectProtocolFees: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getCollectProtocolFeesInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          createMarket: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getCreateMarketInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          deleveragePosition: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getDeleveragePositionInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          faucet: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getFaucetInstructionAsync(
                { ...input, payer: input.payer ?? client.payer },
                {
                  programAddress:
                    instructionConfig?.programAddress ?? config.programAddress,
                },
              ),
            ),
          freezeClosingSnapshot: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getFreezeClosingSnapshotInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          initialize: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getInitializeInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          liquidate: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getLiquidateInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          lpDeposit: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getLpDepositInstructionAsync(
                { ...input, payer: input.payer ?? client.payer },
                {
                  programAddress:
                    instructionConfig?.programAddress ?? config.programAddress,
                },
              ),
            ),
          lpWithdraw: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getLpWithdrawInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          moveReduceOnly: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getMoveReduceOnlyInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          openPosition: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getOpenPositionInstructionAsync(
                { ...input, payer: input.payer ?? client.payer },
                {
                  programAddress:
                    instructionConfig?.programAddress ?? config.programAddress,
                },
              ),
            ),
          processClosing: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getProcessClosingInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          pushSnapshot: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getPushSnapshotInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          reducePosition: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getReducePositionInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          resizeConfig: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getResizeConfigInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          resizePool: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getResizePoolInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          resolveMarket: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getResolveMarketInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          setBorrowCurve: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getSetBorrowCurveInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          setConfig: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getSetConfigInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          setKeeperReward: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getSetKeeperRewardInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          setMarketTier: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getSetMarketTierInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          setPaused: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getSetPausedInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          setRiskTier: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getSetRiskTierInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          settlePosition: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getSettlePositionInstructionAsync(input, {
                programAddress:
                  instructionConfig?.programAddress ?? config.programAddress,
              }),
            ),
          upgradePosition: (input, instructionConfig) =>
            addSelfPlanAndSendFunctions(
              client,
              getUpgradePositionInstruction(
                { ...input, payer: input.payer ?? client.payer },
                {
                  programAddress:
                    instructionConfig?.programAddress ?? config.programAddress,
                },
              ),
            ),
        },
        pdas: {
          config: (pdaConfig) =>
            findConfigPda({
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          pool: (pdaConfig) =>
            findPoolPda({
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          mintAuthority: (pdaConfig) =>
            findMintAuthorityPda({
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          market: (seeds, pdaConfig) =>
            findMarketPda(seeds, {
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          marketRisk: (seeds, pdaConfig) =>
            findMarketRiskPda(seeds, {
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          claim: (seeds, pdaConfig) =>
            findClaimPda(seeds, {
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          vault: (pdaConfig) =>
            findVaultPda({
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          insuranceVault: (pdaConfig) =>
            findInsuranceVaultPda({
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          lpMint: (pdaConfig) =>
            findLpMintPda({
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          traderState: (seeds, pdaConfig) =>
            findTraderStatePda(seeds, {
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
          position: (seeds, pdaConfig) =>
            findPositionPda(seeds, {
              programAddress:
                pdaConfig?.programAddress ?? config.programAddress,
            }),
        },
        identifyAccount: identifyVaultAccount,
        identifyInstruction: identifyVaultInstruction,
        parseInstruction: parseVaultInstruction,
      },
    });
  };
}

type MakeOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
