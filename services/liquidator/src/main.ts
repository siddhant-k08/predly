import type { Address, Account } from "@solana/kit";
import {
  createLogger,
  every,
  fetchJson,
  getEnv,
  loadKeypairSigner,
  nowSecs,
  setGauge,
  snapshotFrom,
  startHealthFromEnv,
  workFail,
  workOk,
} from "@solpred/common";
import {
  buildPartiallySigned,
  createRpc,
  deleverageIx,
  fetchPositions,
  liquidateIx,
  loadProtocol,
  pushSnapshotIx,
  OUTCOME_NAMES,
  sendAndConfirm,
  toTransactionError,
  vaultMath,
  withRisk,
  type Position,
  type Protocol,
} from "@solpred/sdk";

function riskOf(cfg: Protocol["configData"], tier: number | undefined) {
  try {
    return withRisk(cfg, tier ?? 0);
  } catch {
    return null;
  }
}
import { LiquidationConfirmer } from "./confirm";
import { mayLiquidate, shouldCut } from "./deleverage";
import { markFor, PauseLog, type MarkEntry } from "./pause";

const log = createLogger("liquidator");

type Marks = Record<string, MarkEntry>;

async function main() {
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl, {}, { maxPerSecond: env.rpcMaxRps });
  const operator = await loadKeypairSigner(env.operatorKeypair);
  let protocol: Protocol = await loadProtocol(rpc, env.programId);
  if (protocol.operator !== operator.address) throw new Error("OPERATOR_KEYPAIR is not the program operator");

  const positions = new Map<string, Account<Position>>();
  const inFlight = new Set<string>();
  const nextCutTry = new Map<string, number>();
  const failingSince = new Map<string, number>();
  const stuckAfterSecs = Number(process.env.LIQUIDATOR_STUCK_SECS ?? 120);

  function attempted(kind: string, position: string, error?: unknown) {
    if (error === undefined) {
      workOk(kind);
      failingSince.delete(position);
      return;
    }
    workFail(kind, error);
    if (!failingSince.has(position)) failingSince.set(position, Date.now());
  }
  const confirmer = new LiquidationConfirmer(env.liquidationConfirmTicks);

  every(5_000, async () => {
    const all = await fetchPositions(rpc, {}, env.programId);
    positions.clear();
    for (const p of all) positions.set(p.address, p);
    confirmer.retain(new Set(positions.keys()));
    for (const a of nextCutTry.keys()) if (!positions.has(a)) nextCutTry.delete(a);
    for (const a of failingSince.keys()) if (!positions.has(a)) failingSince.delete(a);
    const oldest = Math.min(...failingSince.values());
    setGauge(
      "oldest stuck position (s)",
      failingSince.size ? Math.round((Date.now() - oldest) / 1000) : 0,
      stuckAfterSecs,
      failingSince.size ? `${failingSince.size} position${failingSince.size === 1 ? "" : "s"} with failed attempts` : null,
    );
  }, log, "refreshPositions");

  every(60_000, async () => {
    protocol = await loadProtocol(rpc, env.programId);
  }, log, "refreshConfig");

  const pauses = new PauseLog();
  let serviceDown = false;

  every(1_000, async () => {
    if (positions.size === 0) {
      if (serviceDown) {
        workOk("price service reads");
        serviceDown = false;
      }
      return;
    }
    let marks: Marks;
    try {
      marks = await fetchJson<Marks>(`${env.priceServiceUrl}/marks`, { retries: 1, timeoutMs: 3_000 });
    } catch (e) {
      workFail("price service reads", e);
      if (!serviceDown) {
        serviceDown = true;
        confirmer.clear();
        log.warn("liquidations paused: price service unreachable", { err: (e as Error).message });
      }
      return;
    }
    workOk("price service reads");
    if (serviceDown) {
      serviceDown = false;
      log.info("liquidations resumed: price service answering");
    }
    const cfg = protocol.configData;
    const maxAge = Math.min(env.quoteTtlSecs, cfg.maxPriceAgeSecs - 5);
    const now = nowSecs();
    const withPositions = new Set<string>();
    for (const pos of positions.values()) {
      const m = marks[pos.data.market];
      if (m && m.status !== "Active" && m.status !== "ReduceOnly") continue;
      withPositions.add(pos.data.market);
      const use = markFor(m, pos.data.outcome, maxAge, now);
      const change = pauses.update(pos.data.market, use.kind === "paused", Date.now());
      if (change?.event === "paused" && use.kind === "paused") {
        log.warn(`liquidations paused: ${use.reason}`, { market: pos.data.market, reason: use.reason });
      } else if (change?.event === "resumed") {
        log.info("liquidations resumed", { market: pos.data.market, pausedForSecs: change.pausedForSecs });
      }
      if (inFlight.has(pos.address)) continue;
      if (use.kind !== "usable" || !m) {
        confirmer.observe(pos.address, m?.priceTs ?? 0, false);
        continue;
      }
      const fee = vaultMath.holdingFee(pos.data.notional, BigInt(cfg.holdingFeeBpsPerDay), pos.data.lastFeeTs, BigInt(now));
      if (m?.status === "ReduceOnly" && cutToOneX(pos, use.mark, now)) {
        confirmer.observe(pos.address, use.priceTs, false);
        inFlight.add(pos.address);
        void deleverage(pos, m, use.mark).finally(() => inFlight.delete(pos.address));
        continue;
      }
      const equity = vaultMath.equity(pos.data.margin, vaultMath.pnl(pos.data.shares, pos.data.entryPrice, use.mark), fee);
      const risk = riskOf(cfg, m.riskTier);
      const liquidatable =
        risk !== null &&
        mayLiquidate(m?.status, equity) &&
        vaultMath.positionLiquidatable(
          pos.data.margin, pos.data.openFee, pos.data.holdingFeePaid, pos.data.shares, pos.data.entryPrice,
          use.mark, fee, BigInt(risk.maintMarginBps), vaultMath.liqFloorOf(risk, pos.data.entryPrice),
        );
      if (!confirmer.observe(pos.address, use.priceTs, liquidatable)) continue;
      inFlight.add(pos.address);
      void liquidate(pos, m, use.mark, use.priceTs, confirmer.count(pos.address)).finally(() => inFlight.delete(pos.address));
    }
    pauses.retain(withPositions);
  }, log, "checkMarks");

  function cutToOneX(pos: Account<Position>, mark: bigint, now: number): boolean {
    if ((nextCutTry.get(pos.address) ?? 0) > now) return false;
    return shouldCut(pos.data, mark, BigInt(protocol.configData.holdingFeeBpsPerDay), BigInt(now));
  }

  async function snapshotIx(market: string, entry: MarkEntry) {
    return pushSnapshotIx(protocol, { operator, market: market as Address, ...snapshotFrom(entry) });
  }

  async function deleverage(pos: Account<Position>, entry: MarkEntry, mark: bigint) {
    try {
      const ix = await deleverageIx(protocol, {
        keeper: operator,
        position: { address: pos.address as Address, data: pos.data },
      });
      const ixs = [await snapshotIx(pos.data.market, entry), ix];
      const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, operator, ixs);
      const sig = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
      nextCutTry.set(pos.address, nowSecs() + 60);
      attempted("cut to 1x", pos.address);
      log.info("cut to 1x (reduce-only)", {
        position: pos.address,
        owner: pos.data.owner,
        outcome: OUTCOME_NAMES[pos.data.outcome],
        entry: pos.data.entryPrice,
        mark,
        sharesBefore: pos.data.shares,
        signature: sig,
      });
    } catch (e) {
      const err = toTransactionError(e);
      nextCutTry.set(pos.address, nowSecs() + 10);
      attempted("cut to 1x", pos.address, err.message);
      log.warn("cut to 1x failed", { position: pos.address, err: err.message, code: err.programErrorCode });
    }
  }

  async function liquidate(pos: Account<Position>, entry: MarkEntry, mark: bigint, priceTs: number, confirmedTicks: number) {
    const started = Date.now();
    try {
      const fee = vaultMath.holdingFee(pos.data.notional, BigInt(protocol.configData.holdingFeeBpsPerDay), pos.data.lastFeeTs, BigInt(nowSecs()));
      const ratio = vaultMath.marginRatioBps(pos.data.margin, pos.data.shares, pos.data.entryPrice, mark, fee);
      const plan = vaultMath.liquidationAmounts(
        pos.data.margin, pos.data.shares, pos.data.entryPrice, mark, fee, vaultMath.liquidationRuleOf(protocol.configData, pos.data.entryPrice),
      );
      log.info("liquidating", {
        position: pos.address,
        owner: pos.data.owner,
        outcome: OUTCOME_NAMES[pos.data.outcome],
        entry: pos.data.entryPrice,
        mark,
        marginRatioPct: Number(ratio) / 100,
        full: plan.full,
        sharesClosed: plan.closedShares,
        closePrice: plan.closePrice,
        returned: plan.toTrader,
        tickAgeSecs: nowSecs() - priceTs,
        confirmedTicks,
      });
      const ix = await liquidateIx(protocol, {
        keeper: operator,
        position: { address: pos.address as Address, data: pos.data },
      });
      const ixs = [await snapshotIx(pos.data.market, entry), ix];
      const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, operator, ixs);
      const sig = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
      positions.delete(pos.address);
      attempted("liquidations", pos.address);
      log.info("liquidated", {
        position: pos.address,
        signature: sig,
        tickToConfirmMs: Date.now() - priceTs * 1000,
        sendToConfirmMs: Date.now() - started,
      });
    } catch (e) {
      const err = toTransactionError(e);
      attempted("liquidations", pos.address, err.message);
      log.warn("liquidation failed", { position: pos.address, err: err.message, code: err.programErrorCode });
    }
  }

  startHealthFromEnv();
  log.info("liquidator running", { operator: operator.address, priceService: env.priceServiceUrl, confirmTicks: confirmer.ticks });
}

main().catch((e) => {
  log.error("fatal", { err: e as Error });
  process.exit(1);
});
