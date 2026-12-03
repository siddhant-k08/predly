import { writeFileSync } from "node:fs";
import { dataRightsFrom, getEnv, loadKeypairSigner, sourcePaused } from "@solpred/common";
import {
  buildPartiallySigned,
  createRpc,
  encodeTransaction,
  fetchAllMarkets,
  fetchPositions,
  fetchTokenBalance,
  findAta,
  loadPool,
  loadProtocol,
  marketPhase,
  parseVaultEvents,
  phaseName,
  pushSnapshotIx,
  resolveMarketIx,
  resultSnapshot,
  sendAndConfirm,
  settlePositionIx,
  SOURCE_NAMES,
  SourcePhase,
  type Market,
  type Position,
  type Protocol,
  type SolanaRpc,
} from "@solpred/sdk";
import type { Address, Instruction, KeyPairSigner, Signature } from "@solana/kit";

export type AffectedPosition = {
  position: string;
  owner: string;
  market: string;
  sourceId: string;
  phase: string;
  closeTs: number;
  outcome: "YES" | "NO";
  shares: bigint;
  entryPrice: bigint;
  margin: bigint;
  paidIn: bigint;
  leverageBps: number;
  openedTs: number;
  voidRefund: bigint;
};

export function voidRefund(p: Pick<Position, "margin" | "openFee" | "holdingFeePaid" | "maxPayout">, lpAssets: bigint, reserved: bigint): bigint {
  const refundable = lpAssets - reserved + p.maxPayout;
  const fees = p.openFee + p.holdingFeePaid;
  return p.margin + (fees < refundable ? fees : refundable);
}

export function affectedPositions(
  markets: { address: string; data: Market }[],
  positions: { address: string; data: Position }[],
  paused: (source: number) => boolean,
  pool: { lpAssets: bigint; reserved: bigint },
  nowSecs: number,
): AffectedPosition[] {
  const byAddress = new Map(markets.map((m) => [m.address, m]));
  const out: AffectedPosition[] = [];
  for (const p of positions) {
    const m = byAddress.get(p.data.market);
    if (!m || !paused(m.data.source)) continue;
    out.push({
      position: p.address,
      owner: p.data.owner,
      market: m.address,
      sourceId: m.data.sourceId,
      phase: phaseName(marketPhase(m.data, nowSecs)),
      closeTs: Number(m.data.closeTs),
      outcome: p.data.outcome === 0 ? "YES" : "NO",
      shares: p.data.shares,
      entryPrice: p.data.entryPrice,
      margin: p.data.margin,
      paidIn: p.data.margin + p.data.openFee + p.data.holdingFeePaid,
      leverageBps: p.data.leverageBps,
      openedTs: Number(p.data.openedTs),
      voidRefund: voidRefund(p.data, pool.lpAssets, pool.reserved),
    });
  }
  return out.sort((a, b) => a.closeTs - b.closeTs || a.sourceId.localeCompare(b.sourceId) || a.openedTs - b.openedTs);
}

const units = (v: bigint) => (Number(v) / 1e6).toFixed(2);
const cents = (v: bigint) => `${(Number(v) / 1e4).toFixed(1)}c`;

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const MAX_TX_BYTES = 1_232;
const explorer = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

async function voidIxs(protocol: Protocol, operator: KeyPairSigner, market: Address): Promise<Instruction[]> {
  const { mark } = resultSnapshot(SourcePhase.Voided);
  return [
    await pushSnapshotIx(protocol, { operator, market, mark, index: mark, priceTs: BigInt(Math.floor(Date.now() / 1000)), phase: SourcePhase.Voided }),
    await resolveMarketIx(protocol, { operator, market }),
  ];
}

async function wireSize(rpc: SolanaRpc, operator: KeyPairSigner, ixs: Instruction[]): Promise<{ wire: string; bytes: number }> {
  const { transaction } = await buildPartiallySigned(rpc, operator, ixs);
  const wire = encodeTransaction(transaction);
  return { wire, bytes: Buffer.from(wire, "base64").length };
}

async function simulate(rpc: SolanaRpc, operator: KeyPairSigner, ixs: Instruction[], watch: Address[]) {
  const { wire, bytes } = await wireSize(rpc, operator, ixs);
  const res = (await rpc
    .simulateTransaction(wire as never, {
      encoding: "base64",
      commitment: "confirmed",
      sigVerify: false,
      replaceRecentBlockhash: true,
      ...(watch.length ? { accounts: { encoding: "base64", addresses: watch } } : {}),
    } as never)
    .send()) as unknown as { value: { err: unknown; logs: string[] | null; unitsConsumed?: bigint; accounts: ({ data: [string, string] } | null)[] | null } };
  const v = res.value;
  const post = new Map<Address, bigint>();
  watch.forEach((a, i) => {
    const acc = v.accounts?.[i];
    if (acc) post.set(a, Buffer.from(acc.data[0], "base64").readBigUInt64LE(64));
  });
  return { err: v.err, logs: v.logs ?? [], post, units: v.unitsConsumed ?? 0n, bytes };
}

const settledIn = (logs: readonly string[], position: string) =>
  parseVaultEvents(logs).find((e) => e.name === "PositionSettled" && e.data.position === position)?.data as { payout: bigint; voided: boolean } | undefined;

type Row = { market: Address; sourceId: string; position: Address; owner: Address; ata: Address; data: Position; expected: bigint; estimated: bigint | null; event: bigint | null; ok: boolean; note: string };

async function preview(rpc: SolanaRpc, protocol: Protocol, operator: KeyPairSigner, affected: AffectedPosition[], positions: { address: string; data: Position }[], targets: Set<string>): Promise<Row[]> {
  const rows: Row[] = [];
  for (const a of affected.filter((x) => targets.has(x.market))) {
    const pos = positions.find((x) => x.address === a.position)!;
    const ata = await findAta(pos.data.owner, protocol.usdcMint);
    const pre = await fetchTokenBalance(rpc, ata);
    const settle = await settlePositionIx(protocol, { settler: operator, position: { address: pos.address as Address, data: pos.data } });
    const sim = await simulate(rpc, operator, [...(await voidIxs(protocol, operator, a.market as Address)), settle], [ata]);
    const post = sim.post.get(ata);
    const estimated = sim.err || post === undefined ? null : post - pre;
    const ev = sim.err ? undefined : settledIn(sim.logs, a.position);
    const event = ev ? BigInt(ev.payout) : null;
    const ok = !sim.err && estimated === a.voidRefund && event === a.voidRefund && ev?.voided === true;
    rows.push({
      market: a.market as Address, sourceId: a.sourceId, position: a.position as Address, owner: pos.data.owner, ata, data: pos.data,
      expected: a.voidRefund, estimated, event, ok,
      note: sim.err ? `simulation failed: ${JSON.stringify(sim.err, (_k, x) => (typeof x === "bigint" ? x.toString() : x))}` : `${sim.units} compute units`,
    });
  }
  return rows;
}

async function plannedTransactions(rpc: SolanaRpc, protocol: Protocol, operator: KeyPairSigner, market: Address, rows: Row[]): Promise<Instruction[][]> {
  const settles = await Promise.all(rows.map((r) => settlePositionIx(protocol, { settler: operator, position: { address: r.position, data: r.data } })));
  const txs: Instruction[][] = [];
  let current: Instruction[] = await voidIxs(protocol, operator, market);
  for (const ix of settles) {
    const trial = [...current, ix];
    if ((await wireSize(rpc, operator, trial)).bytes <= MAX_TX_BYTES) {
      current = trial;
    } else {
      txs.push(current);
      current = [ix];
    }
  }
  txs.push(current);
  return txs;
}

async function confirmedPayouts(rpc: SolanaRpc, signature: string, usdcMint: Address) {
  const tx = (await rpc
    .getTransaction(signature as Signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0, encoding: "json" } as never)
    .send()) as unknown as {
    meta: { err: unknown; logMessages: string[] | null; preTokenBalances: TokenBalance[]; postTokenBalances: TokenBalance[] } | null;
  } | null;
  if (!tx?.meta || tx.meta.err) return null;
  const byOwner = new Map<string, bigint>();
  const amount = (list: TokenBalance[], owner: string) => BigInt(list.find((b) => b.owner === owner && b.mint === usdcMint)?.uiTokenAmount.amount ?? "0");
  const owners = new Set(tx.meta.postTokenBalances.filter((b) => b.mint === usdcMint && b.owner).map((b) => b.owner!));
  for (const o of owners) byOwner.set(o, amount(tx.meta.postTokenBalances, o) - amount(tx.meta.preTokenBalances, o));
  return { logs: tx.meta.logMessages ?? [], byOwner };
}

type TokenBalance = { accountIndex: number; mint: string; owner?: string; uiTokenAmount: { amount: string } };

async function main() {
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl);
  const rights = dataRightsFrom();
  const protocol = await loadProtocol(rpc, env.programId);
  const [markets, positions, pool] = await Promise.all([
    fetchAllMarkets(rpc, env.programId),
    fetchPositions(rpc, {}, env.programId),
    loadPool(rpc, env.programId),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const affected = affectedPositions(markets, positions, (s) => sourcePaused(rights, s), pool, now);
  console.log(`paused sources: ${rights.sources.join(", ") || "none"}; ${affected.length} open positions affected`);
  for (const a of affected) {
    console.log(
      `${a.sourceId.padEnd(30)} ${a.phase.padEnd(10)} closes ${new Date(a.closeTs * 1000).toISOString()} | ${a.outcome} ${(a.leverageBps / 10_000).toFixed(1)}x entry ${cents(a.entryPrice)} | paid in ${units(a.paidIn)}, margin ${units(a.margin)} | void refunds ${units(a.voidRefund)} | opened ${new Date(a.openedTs * 1000).toISOString()} | ${a.owner} ${a.position}`,
    );
  }
  const total = affected.reduce((s, a) => s + a.voidRefund, 0n);
  const paidIn = affected.reduce((s, a) => s + a.paidIn, 0n);
  console.log(`totals: paid in ${units(paidIn)}, void refunds ${units(total)} across ${new Set(affected.map((a) => a.market)).size} markets`);
  const out = arg("json");
  if (out) writeFileSync(out, JSON.stringify({ at: now, sources: rights.sources, affected }, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));

  const mode = process.argv[2];
  if (mode === "preview" || mode === "execute") {
    const wanted = arg("markets") ?? "";
    const affectedMarkets = [...new Set(affected.map((a) => a.market))];
    const targets = new Set(wanted === "affected" ? affectedMarkets : wanted.split(",").map((x) => x.trim()).filter(Boolean));
    for (const t of targets) {
      const m = markets.find((x) => x.address === t);
      if (!m) throw new Error(`unknown market ${t}`);
      if (!sourcePaused(rights, m.data.source)) throw new Error(`${m.data.sourceId} is not on a paused source (${SOURCE_NAMES[m.data.source]})`);
    }
    const operator = await loadKeypairSigner(env.operatorKeypair);
    const rows = await preview(rpc, protocol, operator, affected, positions, targets);
    console.log("\npreview against current devnet state, each payout estimated (devnet test USDC):");
    for (const r of rows) {
      console.log(
        `  ${r.ok ? "reconciles" : "MISMATCH  "} ${r.sourceId.padEnd(28)} ${r.position}  owner ${r.owner}  expected ${units(r.expected)}  estimated ${r.estimated === null ? "-" : units(r.estimated)}  event ${r.event === null ? "-" : units(r.event)}  (${r.note})`,
      );
    }
    const estimatedTotal = rows.reduce((t, r) => t + (r.estimated ?? 0n), 0n);
    const expectTotal = arg("expect-total");
    const allOk = rows.length > 0 && rows.every((r) => r.ok);
    const totalOk = expectTotal === undefined || units(estimatedTotal) === expectTotal;
    console.log(`  estimated total ${units(estimatedTotal)} devnet test USDC across ${rows.length} positions on ${targets.size} markets${expectTotal ? `; expected ${expectTotal}: ${totalOk ? "matches" : "DOES NOT MATCH"}` : ""}`);
    const plans = new Map<string, Instruction[][]>();
    for (const t of targets) {
      const txs = await plannedTransactions(rpc, protocol, operator, t as Address, rows.filter((r) => r.market === t));
      plans.set(t, txs);
      const sizes = await Promise.all(txs.map(async (ixs) => (await wireSize(rpc, operator, ixs)).bytes));
      const first = await simulate(rpc, operator, txs[0]!, []);
      console.log(`  ${rows.find((r) => r.market === t)?.sourceId ?? t}: ${txs.length} transaction${txs.length === 1 ? "" : "s"} (${sizes.join(", ")} bytes); the first simulates ${first.err ? `with an error: ${JSON.stringify(first.err)}` : `cleanly in ${first.units} compute units`}`);
      if (first.err) throw new Error("the planned void transaction does not simulate");
    }
    if (!allOk || !totalOk) {
      console.log("\nnot every position reconciles, or the total differs: nothing sent");
      process.exitCode = 1;
      return;
    }
    if (mode === "preview" || !process.argv.includes("--yes")) {
      console.log("\npreview only: run `execute ... --yes` to send");
      return;
    }
    console.log("\nsending:");
    const sent: string[] = [];
    for (const t of targets) {
      for (const ixs of plans.get(t)!) {
        const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, operator, ixs);
        try {
          const signature = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
          sent.push(signature);
          console.log(`  confirmed ${explorer(signature)}`);
        } catch (e) {
          console.log(`  a transaction for ${t} did not land: ${(e as Error).message}; checking each position on chain`);
        }
      }
    }
    console.log("\nverification from confirmed transactions (devnet test USDC):");
    let paidTotal = 0n;
    let verified = 0;
    for (const r of rows) {
      const exists = (await rpc.getAccountInfo(r.position, { encoding: "base64", commitment: "confirmed" }).send()).value !== null;
      let found: { sig: string; payout: bigint; ownerDelta: bigint | undefined } | null = null;
      const candidates = [...sent];
      if (!found) {
        const history = await rpc.getSignaturesForAddress(r.position, { limit: 5, commitment: "confirmed" } as never).send();
        for (const h of history as unknown as { signature: string }[]) if (!candidates.includes(h.signature)) candidates.push(h.signature);
      }
      for (const sig of candidates) {
        const tx = await confirmedPayouts(rpc, sig, protocol.usdcMint);
        const ev = tx ? settledIn(tx.logs, r.position) : undefined;
        if (tx && ev) {
          found = { sig, payout: BigInt(ev.payout), ownerDelta: tx.byOwner.get(r.owner) };
          break;
        }
      }
      if (!exists && found && found.payout === r.estimated) {
        verified++;
        paidTotal += found.payout;
        console.log(`  paid ${units(found.payout)} to ${r.owner} for ${r.position} (${r.sourceId}); owner received ${found.ownerDelta === undefined ? "?" : units(found.ownerDelta)} in that transaction: ${explorer(found.sig)}`);
      } else {
        console.log(`  NOT CONFIRMED ${r.position} (${r.sourceId}): account ${exists ? "still open" : "closed"}, settlement ${found ? `${units(found.payout)} in ${found.sig}` : "not found"}`);
      }
    }
    console.log(`  ${verified} of ${rows.length} refunds confirmed paid, ${units(paidTotal)} devnet test USDC in total`);
    if (verified !== rows.length) process.exitCode = 1;
    return;
  }

  const voidList = arg("void");
  if (!voidList) return;
  const targets = voidList.split(",").map((s) => s.trim()).filter(Boolean);
  for (const t of targets) {
    const m = markets.find((x) => x.address === t);
    if (!m) throw new Error(`unknown market ${t}`);
    if (!sourcePaused(rights, m.data.source)) throw new Error(`${m.data.sourceId} is not on a paused source (${SOURCE_NAMES[m.data.source]})`);
  }
  if (!process.argv.includes("--yes")) {
    console.log(`dry run: would void ${targets.length} market${targets.length === 1 ? "" : "s"}; add --yes to send`);
    return;
  }
  const operator = await loadKeypairSigner(env.operatorKeypair);
  for (const t of targets) {
    const market = t as Address;
    const { mark } = resultSnapshot(SourcePhase.Voided);
    const ixs = [
      await pushSnapshotIx(protocol, { operator, market, mark, index: mark, priceTs: BigInt(Math.floor(Date.now() / 1000)), phase: SourcePhase.Voided }),
      await resolveMarketIx(protocol, { operator, market }),
    ];
    const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, operator, ixs);
    const signature = await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
    console.log(`voided ${t} in ${signature}; the relayer refunds its positions`);
  }
}

if (process.argv[1]?.endsWith("exit-plan.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
