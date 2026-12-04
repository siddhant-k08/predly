import type { Address, Instruction, TransactionSigner } from "@solana/kit";
import { findAta, findMarketAddress, findPositionAddress, marketIdFor } from "./addresses";
import type { Protocol } from "./accounts";
import {
  getAddMarginInstructionAsync,
  getAdminMintInstructionAsync,
  getCloseMarketInstructionAsync,
  getClosePositionInstructionAsync,
  getReducePositionInstructionAsync,
  getResizeConfigInstructionAsync,
  getResizePoolInstructionAsync,
  getSetBorrowCurveInstructionAsync,
  getSetKeeperRewardInstructionAsync,
  getSetMarketTierInstruction,
  getSetRiskTierInstruction,
  getUpgradePositionInstruction,
  type BorrowCurveArgs,
  type KeeperRewardArgs,
  type RiskTierArgs,
  getCollectProtocolFeesInstructionAsync,
  getCreateMarketInstructionAsync,
  getFaucetInstructionAsync,
  getFreezeClosingSnapshotInstructionAsync,
  getMoveReduceOnlyInstructionAsync,
  getProcessClosingInstructionAsync,
  getDeleveragePositionInstructionAsync,
  getLiquidateInstructionAsync,
  getLpDepositInstructionAsync,
  getLpWithdrawInstructionAsync,
  getOpenPositionInstructionAsync,
  getPushSnapshotInstructionAsync,
  getResolveMarketInstructionAsync,
  getSetPausedInstructionAsync,
  getSettlePositionInstructionAsync,
  type Position,
  type SourcePhase,
} from "./generated";

type PositionRef = { address: Address; data: Pick<Position, "market" | "owner" | "rentPayer"> };

function cfg(p: Protocol) {
  return { programAddress: p.programAddress };
}

export async function openPositionIx(
  p: Protocol,
  a: {
    payer: TransactionSigner;
    owner: TransactionSigner;
    market: Address;
    nonce: bigint;
    outcome: number;
    marginIn: bigint;
    leverageBps: number;
    price: bigint;
    priceTs: bigint;
    maxNotional: bigint;
    expiry: bigint;
  },
): Promise<{ instruction: Instruction; position: Address }> {
  const ownerUsdc = await findAta(a.owner.address, p.usdcMint);
  const position = await findPositionAddress(a.owner.address, a.market, a.nonce, p.programAddress);
  const instruction = await getOpenPositionInstructionAsync(
    {
      payer: a.payer,
      owner: a.owner,
      config: p.config,
      pool: p.pool,
      market: a.market,
      position,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
      ownerUsdc,
      nonce: a.nonce,
      outcome: a.outcome,
      marginIn: a.marginIn,
      leverageBps: a.leverageBps,
      price: a.price,
      priceTs: a.priceTs,
      maxNotional: a.maxNotional,
      expiry: a.expiry,
    },
    cfg(p),
  );
  return { instruction, position };
}

export async function closePositionIx(
  p: Protocol,
  a: { owner: TransactionSigner; position: PositionRef; price: bigint; priceTs: bigint; maxShares: bigint; expiry: bigint },
): Promise<Instruction> {
  return getClosePositionInstructionAsync(
    {
      owner: a.owner,
      config: p.config,
      pool: p.pool,
      market: a.position.data.market,
      position: a.position.address,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
      ownerUsdc: await findAta(a.owner.address, p.usdcMint),
      rentPayer: a.position.data.rentPayer,
      price: a.price,
      priceTs: a.priceTs,
      maxShares: a.maxShares,
      expiry: a.expiry,
    },
    cfg(p),
  );
}

export async function addMarginIx(
  p: Protocol,
  a: { owner: TransactionSigner; position: PositionRef; amount: bigint },
): Promise<Instruction> {
  return getAddMarginInstructionAsync(
    {
      owner: a.owner,
      config: p.config,
      pool: p.pool,
      market: a.position.data.market,
      position: a.position.address,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
      ownerUsdc: await findAta(a.owner.address, p.usdcMint),
      amount: a.amount,
    },
    cfg(p),
  );
}

export async function liquidateIx(
  p: Protocol,
  a: { keeper: TransactionSigner; position: PositionRef; keeperUsdc?: Address },
): Promise<Instruction> {
  return getLiquidateInstructionAsync(
    {
      keeper: a.keeper,
      config: p.config,
      pool: p.pool,
      market: a.position.data.market,
      position: a.position.address,
      owner: a.position.data.owner,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
      ownerUsdc: await findAta(a.position.data.owner, p.usdcMint),
      rentPayer: a.position.data.rentPayer,
      keeperUsdc: a.keeperUsdc,
    },
    cfg(p),
  );
}

export async function deleverageIx(
  p: Protocol,
  a: { keeper: TransactionSigner; position: PositionRef },
): Promise<Instruction> {
  return getDeleveragePositionInstructionAsync(
    {
      keeper: a.keeper,
      config: p.config,
      pool: p.pool,
      market: a.position.data.market,
      position: a.position.address,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
    },
    cfg(p),
  );
}

export async function pushSnapshotIx(
  p: Protocol,
  a: {
    operator: TransactionSigner;
    market: Address;
    mark: readonly [bigint, bigint];
    index: readonly [bigint, bigint];
    priceTs: bigint;
    phase: SourcePhase;
  },
): Promise<Instruction> {
  return getPushSnapshotInstructionAsync(
    {
      operator: a.operator,
      config: p.config,
      market: a.market,
      mark: [a.mark[0], a.mark[1]],
      index: [a.index[0], a.index[1]],
      priceTs: a.priceTs,
      phase: a.phase,
    },
    cfg(p),
  );
}

export async function moveReduceOnlyIx(
  p: Protocol,
  a: { operator: TransactionSigner; market: Address; reduceOnlyTs: bigint },
): Promise<Instruction> {
  return getMoveReduceOnlyInstructionAsync(
    { operator: a.operator, config: p.config, market: a.market, reduceOnlyTs: a.reduceOnlyTs },
    cfg(p),
  );
}

export async function freezeClosingSnapshotIx(
  p: Protocol,
  a: { operator: TransactionSigner; market: Address },
): Promise<Instruction> {
  return getFreezeClosingSnapshotInstructionAsync({ operator: a.operator, config: p.config, market: a.market }, cfg(p));
}

export async function processClosingIx(
  p: Protocol,
  a: { processor: TransactionSigner; position: PositionRef },
): Promise<Instruction> {
  return getProcessClosingInstructionAsync(
    {
      processor: a.processor,
      config: p.config,
      pool: p.pool,
      market: a.position.data.market,
      position: a.position.address,
      owner: a.position.data.owner,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
      ownerUsdc: await findAta(a.position.data.owner, p.usdcMint),
      rentPayer: a.position.data.rentPayer,
    },
    cfg(p),
  );
}

export async function settlePositionIx(
  p: Protocol,
  a: { settler: TransactionSigner; position: PositionRef },
): Promise<Instruction> {
  return getSettlePositionInstructionAsync(
    {
      settler: a.settler,
      config: p.config,
      pool: p.pool,
      market: a.position.data.market,
      position: a.position.address,
      owner: a.position.data.owner,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
      ownerUsdc: await findAta(a.position.data.owner, p.usdcMint),
      rentPayer: a.position.data.rentPayer,
    },
    cfg(p),
  );
}

export async function faucetIx(
  p: Protocol,
  a: { payer: TransactionSigner; user: TransactionSigner; amount: bigint },
): Promise<Instruction> {
  return getFaucetInstructionAsync(
    {
      payer: a.payer,
      user: a.user,
      config: p.config,
      usdcMint: p.usdcMint,
      mintAuthority: p.mintAuthority,
      amount: a.amount,
    },
    cfg(p),
  );
}

export async function adminMintIx(
  p: Protocol,
  a: { admin: TransactionSigner; destination: Address; amount: bigint },
): Promise<Instruction> {
  return getAdminMintInstructionAsync(
    {
      admin: a.admin,
      config: p.config,
      usdcMint: p.usdcMint,
      mintAuthority: p.mintAuthority,
      destination: a.destination,
      amount: a.amount,
    },
    cfg(p),
  );
}

export async function reducePositionIx(
  p: Protocol,
  a: { owner: TransactionSigner; position: { address: Address; data: Position }; closeShares: bigint; price: bigint; priceTs: bigint; expiry: bigint },
): Promise<Instruction> {
  return getReducePositionInstructionAsync(
    {
      owner: a.owner,
      config: p.config,
      pool: p.pool,
      market: a.position.data.market,
      position: a.position.address,
      vault: p.vault,
      insuranceVault: p.insuranceVault,
      usdcMint: p.usdcMint,
      ownerUsdc: await findAta(a.owner.address, p.usdcMint),
      closeShares: a.closeShares,
      price: a.price,
      priceTs: a.priceTs,
      expiry: a.expiry,
    },
    cfg(p),
  );
}

export async function resizeConfigIx(p: Protocol, a: { admin: TransactionSigner }): Promise<Instruction> {
  return getResizeConfigInstructionAsync({ admin: a.admin, config: p.config }, cfg(p));
}

export async function resizePoolIx(p: Protocol, a: { admin: TransactionSigner }): Promise<Instruction> {
  return getResizePoolInstructionAsync({ admin: a.admin, config: p.config, pool: p.pool }, cfg(p));
}

export function upgradePositionIx(p: Protocol, a: { payer: TransactionSigner; position: Address }): Instruction {
  return getUpgradePositionInstruction({ payer: a.payer, position: a.position }, cfg(p));
}

export async function setBorrowCurveIx(p: Protocol, a: { admin: TransactionSigner; curve: BorrowCurveArgs }): Promise<Instruction> {
  return getSetBorrowCurveInstructionAsync({ admin: a.admin, config: p.config, pool: p.pool, curve: a.curve }, cfg(p));
}

export function setRiskTierIx(p: Protocol, a: { admin: TransactionSigner; index: number; tier: RiskTierArgs }): Instruction {
  return getSetRiskTierInstruction({ admin: a.admin, config: p.config, index: a.index, tier: a.tier }, cfg(p));
}

export function setMarketTierIx(p: Protocol, a: { admin: TransactionSigner; market: Address; riskTier: number }): Instruction {
  return getSetMarketTierInstruction({ admin: a.admin, config: p.config, market: a.market, riskTier: a.riskTier }, cfg(p));
}

export async function setKeeperRewardIx(p: Protocol, a: { admin: TransactionSigner; reward: KeeperRewardArgs }): Promise<Instruction> {
  return getSetKeeperRewardInstructionAsync({ admin: a.admin, config: p.config, pool: p.pool, reward: a.reward }, cfg(p));
}

export function legacyLpInstruction(ix: Instruction): Instruction {
  const accounts = ix.accounts ?? [];
  const last = accounts[accounts.length - 1];
  if (!ix.data || last?.address !== "Sysvar1nstructions1111111111111111111111111")
    throw new Error("not an LP instruction with the instructions sysvar last");
  return { ...ix, data: ix.data.slice(0, 16), accounts: accounts.slice(0, -1) };
}

export type LpQuoteArgs = { sharePrice: bigint; priceTs: bigint; expiry: bigint };

export async function lpDepositIx(
  p: Protocol,
  a: { payer: TransactionSigner; owner: TransactionSigner; amount: bigint; minShares?: bigint; quote?: LpQuoteArgs },
): Promise<Instruction> {
  return getLpDepositInstructionAsync(
    {
      payer: a.payer,
      owner: a.owner,
      config: p.config,
      pool: p.pool,
      vault: p.vault,
      lpMint: p.lpMint,
      usdcMint: p.usdcMint,
      ownerUsdc: await findAta(a.owner.address, p.usdcMint),
      ownerLp: await findAta(a.owner.address, p.lpMint),
      amount: a.amount,
      minShares: a.minShares ?? 0n,
      sharePrice: a.quote?.sharePrice ?? 0n,
      priceTs: a.quote?.priceTs ?? 0n,
      expiry: a.quote?.expiry ?? 0n,
    },
    cfg(p),
  );
}

export async function lpWithdrawIx(
  p: Protocol,
  a: { owner: TransactionSigner; shares: bigint; minUsdc?: bigint; quote?: LpQuoteArgs },
): Promise<Instruction> {
  return getLpWithdrawInstructionAsync(
    {
      owner: a.owner,
      config: p.config,
      pool: p.pool,
      vault: p.vault,
      lpMint: p.lpMint,
      usdcMint: p.usdcMint,
      ownerLp: await findAta(a.owner.address, p.lpMint),
      ownerUsdc: await findAta(a.owner.address, p.usdcMint),
      shares: a.shares,
      minUsdc: a.minUsdc ?? 0n,
      sharePrice: a.quote?.sharePrice ?? 0n,
      priceTs: a.quote?.priceTs ?? 0n,
      expiry: a.quote?.expiry ?? 0n,
    },
    cfg(p),
  );
}

export async function createMarketIx(
  p: Protocol,
  a: { operator: TransactionSigner; source: number; sourceId: string; closeTs: bigint; reduceOnlyTs: bigint; riskTier?: number },
): Promise<{ instruction: Instruction; market: Address }> {
  const marketId = await marketIdFor(a.source, a.sourceId);
  const market = await findMarketAddress(a.source, a.sourceId, p.programAddress);
  const instruction = await getCreateMarketInstructionAsync(
    {
      operator: a.operator,
      config: p.config,
      market,
      marketId,
      source: a.source,
      sourceId: a.sourceId,
      closeTs: a.closeTs,
      reduceOnlyTs: a.reduceOnlyTs,
      riskTier: a.riskTier ?? 0,
    },
    cfg(p),
  );
  return { instruction, market };
}

export async function closeMarketIx(
  p: Protocol,
  a: { caller: TransactionSigner; market: Address },
): Promise<Instruction> {
  return getCloseMarketInstructionAsync(
    { caller: a.caller, config: p.config, market: a.market },
    cfg(p),
  );
}

export async function resolveMarketIx(
  p: Protocol,
  a: { operator: TransactionSigner; market: Address },
): Promise<Instruction> {
  return getResolveMarketInstructionAsync({ operator: a.operator, config: p.config, market: a.market }, cfg(p));
}

export async function setPausedIx(
  p: Protocol,
  a: { authority: TransactionSigner; paused: boolean },
): Promise<Instruction> {
  return getSetPausedInstructionAsync(
    { authority: a.authority, config: p.config, paused: a.paused },
    cfg(p),
  );
}

export async function collectProtocolFeesIx(
  p: Protocol,
  a: { admin: TransactionSigner },
): Promise<Instruction> {
  return getCollectProtocolFeesInstructionAsync(
    {
      admin: a.admin,
      config: p.config,
      pool: p.pool,
      vault: p.vault,
      usdcMint: p.usdcMint,
      treasury: p.treasury,
    },
    cfg(p),
  );
}
