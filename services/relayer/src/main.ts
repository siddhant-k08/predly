import type { Account, Address, Instruction } from "@solana/kit";
import {
  createLogger,
  createSourceRegistry,
  dataRightsFrom,
  every,
  fetchJson,
  getEnv,
  loadKeypairSigner,
  nowSecs,
  reduceOnlyLeadSecs,
  setGauge,
  sourceHold,
  snapshotFrom,
  sourcePaused,
  startHealthFromEnv,
  workFail,
  workOk,
  type MarkEntry,
} from "@solpred/common";
import {
  buildPartiallySigned,
  closeMarketIx,
  createRpc,
  fetchAllMarkets,
  fetchMarket,
  fetchPositions,
  freezeClosingSnapshotIx,
  loadProtocol,
  moveReduceOnlyIx,
  processClosingIx,
  pushSnapshotIx,
  resolveMarketIx,
  resultSnapshot,
  sendAndConfirm,
  settlePositionIx,
  SourcePhase,
  toTransactionError,
  type Market,
  vaultMath,
} from "@solpred/sdk";
import { closingMarksProblem, earlierReduceOnly, FailureStreaks, freezeMode, needsSettlement, needsSync, pausedAction, secondsPastSettlingWindow, syncAction } from "./plan";

const log = createLogger("relayer");
const SETTLE_BATCH = Number(process.env.SETTLE_BATCH ?? 4);
const SYNC_FAILURES_ALERT = Number(process.env.SYNC_FAILURES_ALERT ?? 3);

async function main() {
  if (!Number.isSafeInteger(SETTLE_BATCH) || SETTLE_BATCH < 1) throw new Error("SETTLE_BATCH must be a positive integer");
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl, {}, { maxPerSecond: env.rpcMaxRps });
  const operator = await loadKeypairSigner(env.operatorKeypair);
  const protocol = await loadProtocol(rpc, env.programId);
  if (protocol.operator !== operator.address) throw new Error("OPERATOR_KEYPAIR is not the program operator");
  const rights = dataRightsFrom();
  const sources = createSourceRegistry(env, rights);
  const frozenSeen = new Set<string>();
  const syncFailures = new FailureStreaks();
  const heldSeen = new Set<string>();

  async function send(ixs: Instruction[], label: string, fields: Record<string, unknown>) {
    try {
      const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, operator, ixs);
      const signature = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
      log.info(label, { ...fields, signature });
      workOk("relayer transactions");
      return true;
    } catch (e) {
      const err = toTransactionError(e);
      workFail("relayer transactions", `${label}: ${err.message}`);
      log.warn(`${label} failed`, { ...fields, err: err.message, code: err.programErrorCode, logs: err.logs?.slice(-6) });
      return false;
    }
  }

  async function resultSnapshotIx(market: Address, phase: SourcePhase): Promise<Instruction> {
    const { mark } = resultSnapshot(phase);
    return pushSnapshotIx(protocol, { operator, market, mark, index: mark, priceTs: BigInt(nowSecs()), phase });
  }

  async function atRiskPositions(market: Address) {
    const all = await fetchPositions(rpc, { market }, env.programId);
    return all.filter((p) => vaultMath.needsClosing(p.data.margin, p.data.openFee, p.data.holdingFeePaid, p.data.shares, p.data.entryPrice));
  }

  async function processAtRisk(market: Address, fields: Record<string, unknown>) {
    for (const p of await atRiskPositions(market)) {
      const ix = await processClosingIx(protocol, { processor: operator, position: { address: p.address as Address, data: p.data } });
      await send([ix], "processed at the closing snapshot", { ...fields, position: p.address });
    }
  }

  async function syncMarket(m: Account<Market>, held: string[]) {
    const { status, sourceId, source } = m.data;
    if (!needsSync(status)) return;
    const adapter = sources.get(source);
    if (!adapter) return;
    const info = await adapter.fetchMarket(sourceId);
    const market = m.address as Address;
    const fields = { market, sourceId, sourceStatus: info.status };
    if (sourceHold(info, adapter.name)) {
      held.push(`${sourceId} (${info.rawStatus ?? "unknown status"})`);
      if (!heldSeen.has(m.address)) log.warn("source paused the market: holding it, no new positions", { ...fields, rawStatus: info.rawStatus });
      heldSeen.add(m.address);
      return;
    }
    if (heldSeen.delete(m.address)) log.info("source reopened the market", fields);

    const earlier = earlierReduceOnly(m.data, info, nowSecs(), reduceOnlyLeadSecs(sourceId, env));
    if (earlier !== null) {
      await send([await moveReduceOnlyIx(protocol, { operator, market, reduceOnlyTs: earlier })], "reduce-only brought forward", {
        ...fields,
        sourceCloseTime: info.closeTime,
        reduceOnlyTs: earlier,
      });
    }
    const fresh = earlier === null ? m.data : (await fetchMarket(rpc, market)).data;
    const mode = freezeMode(fresh, info.status);
    if (mode === "push") {
      const marks = await fetchJson<Record<string, MarkEntry>>(`${env.priceServiceUrl}/marks`, { retries: 1, timeoutMs: 3_000 }).catch(() => null);
      const entry = marks?.[market];
      const snap = entry ? snapshotFrom(entry) : null;
      const problem = snap ? closingMarksProblem(snap, nowSecs(), protocol.configData.maxPriceAgeSecs) : null;
      if (snap && problem) {
        log.warn("closing snapshot waits for usable marks", { ...fields, problem, mark: snap.mark, priceTs: snap.priceTs });
      } else if (snap) {
        const push = await pushSnapshotIx(protocol, { operator, market, ...snap, phase: SourcePhase.Closed });
        if (await send([push, await freezeClosingSnapshotIx(protocol, { operator, market })], "closing snapshot frozen", { ...fields, mark: snap.mark, priceTs: snap.priceTs })) {
          await processAtRisk(market, fields);
        }
      } else {
        log.warn("no live marks to freeze a closing snapshot", fields);
      }
    } else if (mode === "existing") {
      log.warn("source result seen before any closing snapshot", fields);
      if (await send([await freezeClosingSnapshotIx(protocol, { operator, market })], "closing snapshot frozen from the latest snapshot", fields)) {
        await processAtRisk(market, fields);
      } else {
        log.warn("no usable pre-result snapshot: positions at risk settle at the result (P1-05 rule)", { ...fields, atRisk: fresh.atRiskPositions });
      }
    }

    const action = syncAction(status, info);
    if (!action) return;

    if (action.kind === "resolve") {
      const phase = action.winningOutcome === 0 ? SourcePhase.ResolvedYes : SourcePhase.ResolvedNo;
      const ixs: Instruction[] = [await resultSnapshotIx(market, phase)];
      if (action.close) ixs.push(await closeMarketIx(protocol, { caller: operator, market }));
      ixs.push(await resolveMarketIx(protocol, { operator, market }));
      await send(ixs, "resolved", { ...fields, winner: action.winningOutcome === 0 ? "YES" : "NO", openPositions: m.data.openPositions });
      return true;
    } else if (action.kind === "void") {
      await send([await resultSnapshotIx(market, SourcePhase.Voided), await resolveMarketIx(protocol, { operator, market })], "voided", fields);
      return true;
    } else {
      await send([await closeMarketIx(protocol, { caller: operator, market })], "closed", fields);
    }
  }

  async function settleMarket(m: Account<Market>) {
    if (m.data.closingFrozenAt > 0n && m.data.atRiskPositions > 0) {
      await processAtRisk(m.address as Address, { market: m.address, sourceId: m.data.sourceId });
    }
    const positions = await fetchPositions(rpc, { market: m.address as Address }, env.programId);
    for (let i = 0; i < positions.length; i += SETTLE_BATCH) {
      const chunk = positions.slice(i, i + SETTLE_BATCH);
      const ixs = await Promise.all(
        chunk.map((p) => settlePositionIx(protocol, { settler: operator, position: { address: p.address as Address, data: p.data } })),
      );
      const fields = { market: m.address, sourceId: m.data.sourceId };
      if ((await send(ixs, "settled", { ...fields, count: chunk.length })) || chunk.length === 1) continue;
      for (let j = 0; j < chunk.length; j++) {
        await send([ixs[j]!], "settled", { ...fields, count: 1, position: chunk[j]!.address });
      }
    }
  }

  async function pausedMarket(m: Account<Market>): Promise<boolean> {
    const action = pausedAction(m.data, nowSecs());
    const fields = { market: m.address, sourceId: m.data.sourceId, openPositions: m.data.openPositions };
    if (action === "freeze") {
      if (!frozenSeen.has(m.address)) log.info("frozen until the exit and settlement plan: source data rights pending", fields);
      frozenSeen.add(m.address);
      return true;
    }
    if (action === "void") {
      const market = m.address as Address;
      await send([await resultSnapshotIx(market, SourcePhase.Voided), await resolveMarketIx(protocol, { operator, market })], "voided after its close: source data rights pending, no positions", fields);
    }
    return false;
  }

  every(Number(process.env.RELAYER_INTERVAL_MS ?? 15_000), async () => {
    const markets = await fetchAllMarkets(rpc, env.programId);
    const held: string[] = [];
    let frozen = 0;
    let resolutionAttempted = false;
    const checked = new Set<string>();
    for (const m of markets) {
      if (!needsSync(m.data.status)) continue;
      checked.add(m.address);
      try {
        if (sourcePaused(rights, m.data.source)) {
          if (await pausedMarket(m)) frozen++;
        } else if (await syncMarket(m, held)) {
          resolutionAttempted = true;
        }
        syncFailures.record(m.address, null);
      } catch (e) {
        syncFailures.record(m.address, `${m.data.sourceId}: ${(e as Error).message}`);
        log.warn("sync failed", { market: m.address, sourceId: m.data.sourceId, err: e as Error });
      }
    }
    syncFailures.keepOnly(checked);
    const failing = syncFailures.atLeast(SYNC_FAILURES_ALERT);
    setGauge(
      "markets failing to sync",
      failing.length,
      0,
      failing.length ? failing.map((f) => `${f.error} (${f.count} times in a row)`).join("; ") : null,
    );
    let worstLate = 0;
    let lateMarkets = 0;
    let settlementError: Error | undefined;
    const settlementMarkets = resolutionAttempted ? await fetchAllMarkets(rpc, env.programId) : markets;
    for (const m of settlementMarkets) {
      const late = secondsPastSettlingWindow(m.data, nowSecs());
      if (late !== null) {
        lateMarkets++;
        worstLate = Math.max(worstLate, late);
        log.error("settling window missed", { market: m.address, sourceId: m.data.sourceId, openPositions: m.data.openPositions, secondsLate: late });
      }
      if (needsSettlement(m.data)) {
        try {
          await settleMarket(m);
        } catch (e) {
          settlementError = e instanceof Error ? e : new Error(String(e));
          log.warn("settlement scan failed", { market: m.address, err: e as Error });
          continue;
        }
      }
    }
    if (settlementError) workFail("settlement scan", settlementError);
    else workOk("settlement scan");
    setGauge(
      "markets frozen for source data rights",
      frozen,
      Number.MAX_SAFE_INTEGER,
      frozen ? `${frozen} market${frozen === 1 ? "" : "s"} with open positions wait for the exit and settlement plan` : null,
    );
    setGauge(
      "markets paused at the source",
      held.length,
      0,
      held.length ? `${held.join(", ")}: no new positions until the source reopens` : null,
    );
    setGauge(
      "settlement overdue (s)",
      worstLate,
      0,
      lateMarkets ? `${lateMarkets} market${lateMarkets === 1 ? "" : "s"} past the settling deadline` : null,
    );
  }, log, "tick");

  startHealthFromEnv();
  log.info("relayer running", { operator: operator.address, pausedSources: rights.sources });
}

main().catch((e) => {
  log.error("fatal", { err: e as Error });
  process.exit(1);
});
