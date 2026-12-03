import { getEnv } from "@solpred/common";
import { createRpc, loadProtocol, vaultMath } from "@solpred/sdk";
import type { Address, Signature } from "@solana/kit";

type EventRow = { signature: string; slot: number; time: number | null; name: string; position: string | null; owner: string | null; market: string | null; data: Record<string, string | number | boolean | null> };

const CURVE = { startTs: 1n, minBpsPerDay: 5, kinkUtilizationBps: 6_000, kinkBpsPerDay: 25, maxBpsPerDay: 400 };
const PRICE_SCALE = 1_000_000n;
const units = (v: bigint) => (Number(v) / 1e6).toFixed(6);
const pct = (bps: bigint) => `${(Number(bps) / 100).toFixed(2)}%`;
const big = (v: unknown) => BigInt(String(v ?? "0"));
const payoutOf = (shares: bigint, entry: bigint) => (shares * (PRICE_SCALE - entry) + PRICE_SCALE - 1n) / PRICE_SCALE;

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

async function main() {
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl);
  const indexer = arg("indexer", env.indexerUrl ?? "http://127.0.0.1:8788");
  const protocol = await loadProtocol(rpc, env.programId);
  const rows = ((await (await fetch(`${indexer}/api/events?limit=2000`)).json()) as EventRow[]).reverse();
  if (rows.length >= 2000) throw new Error("the indexer returned its maximum page; the history is longer than one page");

  const sigs = [...new Set(rows.map((r) => r.signature))];
  let confirmed = 0;
  for (let i = 0; i < sigs.length; i += 200) {
    const st = await rpc.getSignatureStatuses(sigs.slice(i, i + 200) as Signature[], { searchTransactionHistory: true }).send();
    confirmed += st.value.filter((s) => s && s.err === null && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")).length;
  }
  const poolSigs: string[] = [];
  let before: string | undefined;
  for (;;) {
    const page = (await rpc.getSignaturesForAddress(protocol.pool, { limit: 1000, ...(before ? { before } : {}) } as never).send()) as unknown as { signature: string; err: unknown }[];
    for (const p of page) if (p.err === null) poolSigs.push(p.signature);
    if (page.length < 1000) break;
    before = page[page.length - 1]!.signature;
  }
  const indexed = new Set(sigs);
  const missing = poolSigs.filter((s) => !indexed.has(s));
  console.log(`history: ${rows.length} program events in ${sigs.length} transactions from the indexer; ${confirmed} of ${sigs.length} confirmed on-chain without error`);
  console.log(`completeness: ${poolSigs.length - missing.length} of ${poolSigs.length} successful transactions that touched the pool account are indexed${missing.length ? `; not indexed: ${missing.slice(0, 5).join(", ")}` : ""}`);

  const ts = (r: EventRow) => big(r.data.ts ?? r.time);
  const changes: { ts: bigint; lpAssets: bigint; reserved: bigint }[] = [];
  let lp: bigint | null = null;
  let reserved = 0n;
  for (const r of rows) {
    if (r.data.poolLpAssets !== undefined && r.data.poolReserved !== undefined) {
      lp = big(r.data.poolLpAssets);
      reserved = big(r.data.poolReserved);
    } else if ((r.name === "LpDeposited" || r.name === "LpWithdrawn") && r.data.lpAssets !== undefined) {
      lp = big(r.data.lpAssets);
    } else continue;
    changes.push({ ts: ts(r), lpAssets: lp, reserved });
  }
  if (!changes.length) throw new Error("no event carries the pool's state");
  const now = BigInt(Math.floor(Date.now() / 1000));
  const indexAt: bigint[] = [0n];
  for (let i = 1; i < changes.length; i++) {
    const prev = changes[i - 1]!;
    const rate = vaultMath.borrowRateBpsPerDay(CURVE, vaultMath.utilizationBps(prev.reserved, prev.lpAssets));
    indexAt.push(vaultMath.borrowIndexAfter(indexAt[i - 1]!, rate, changes[i]!.ts - prev.ts));
  }
  const indexOf = (t: bigint) => {
    let i = 0;
    while (i + 1 < changes.length && changes[i + 1]!.ts <= t) i++;
    const c = changes[i]!;
    const rate = vaultMath.borrowRateBpsPerDay(CURVE, vaultMath.utilizationBps(c.reserved, c.lpAssets));
    return vaultMath.borrowIndexAfter(indexAt[i]!, rate, t > c.ts ? t - c.ts : 0n);
  };

  const weights = new Map<string, bigint>();
  const bucket = (u: bigint) => (u < 50n ? "0-0.5%" : u < 100n ? "0.5-1%" : u < 200n ? "1-2%" : u < 500n ? "2-5%" : u < 6_000n ? "5-60%" : "60-100%");
  let maxU = 0n;
  let minU: bigint | null = null;
  for (let i = 0; i < changes.length; i++) {
    const c = changes[i]!;
    const end = changes[i + 1]?.ts ?? now;
    const u = vaultMath.utilizationBps(c.reserved, c.lpAssets);
    maxU = u > maxU ? u : maxU;
    minU = minU === null || u < minU ? u : minU;
    weights.set(bucket(u), (weights.get(bucket(u)) ?? 0n) + (end - c.ts));
  }
  const span = now - changes[0]!.ts;
  console.log(`utilization observed ${pct(minU ?? 0n)} to ${pct(maxU)} between the first event and now (${(Number(span) / 3600).toFixed(1)} h; time-weighted):`);
  for (const b of ["0-0.5%", "0.5-1%", "1-2%", "2-5%", "5-60%", "60-100%"]) {
    const w = weights.get(b) ?? 0n;
    console.log(`  ${b.padEnd(8)} ${w === 0n ? "no observed time" : `${((Number(w) / Number(span)) * 100).toFixed(1)}% of the time`}`);
  }
  const observedRates = [...new Set(changes.map((c) => vaultMath.borrowRateBpsPerDay(CURVE, vaultMath.utilizationBps(c.reserved, c.lpAssets))))];
  console.log(`rates the proposed curve would have charged at those utilizations: ${observedRates.sort().join(", ")} bps a day of reserved payout`);

  type Pos = { position: string; owner: string; market: string; outcome: string; entry: bigint; opened: bigint; segments: { from: bigint; payout: bigint }[]; end: bigint | null; endName: string | null; holdingFee: bigint };
  const positions = new Map<string, Pos>();
  for (const r of rows) {
    if (!r.position) continue;
    if (r.name === "PositionOpened") {
      positions.set(r.position, {
        position: r.position, owner: r.owner ?? "", market: r.market ?? "", outcome: Number(r.data.outcome) === 0 ? "YES" : "NO",
        entry: big(r.data.entryPrice), opened: ts(r), segments: [{ from: ts(r), payout: payoutOf(big(r.data.shares), big(r.data.entryPrice)) }], end: null, endName: null, holdingFee: 0n,
      });
      continue;
    }
    const p = positions.get(r.position);
    if (!p) continue;
    p.holdingFee += big(r.data.holdingFee);
    const left = r.name === "PositionReduced" ? r.data.sharesLeft : r.name === "PositionDeleveraged" ? r.data.sharesAfter : r.name === "PositionLiquidated" && r.data.full === false ? r.data.sharesAfter : undefined;
    if (left !== undefined) p.segments.push({ from: ts(r), payout: payoutOf(big(left), p.entry) });
    if (r.name === "PositionClosed" || r.name === "PositionSettled" || (r.name === "PositionLiquidated" && r.data.full !== false)) {
      p.end = ts(r);
      p.endName = r.name;
    }
  }
  console.log(`\nestimated borrow fee for each actual position under the proposed curve (estimates, devnet test USDC), next to the holding fee the program actually charged:`);
  let totalEst = 0n;
  let totalFlat = 0n;
  const list = [...positions.values()].sort((a, b) => Number(a.opened - b.opened));
  for (const p of list) {
    const end = p.end ?? now;
    let est = 0n;
    for (let i = 0; i < p.segments.length; i++) {
      const s = p.segments[i]!;
      const segEnd = p.segments[i + 1]?.from ?? end;
      est += vaultMath.borrowFee(s.payout, indexOf(segEnd), indexOf(s.from));
    }
    totalEst += est;
    totalFlat += p.holdingFee;
    const hours = (Number(end - p.opened) / 3600).toFixed(2);
    console.log(`  ${p.position.slice(0, 8)} ${p.outcome.padEnd(3)} market ${p.market.slice(0, 8)} held ${hours.padStart(6)} h, payout at open ${units(p.segments[0]!.payout).padStart(12)} | estimated borrow fee ${units(est).padStart(10)} | holding fee charged ${units(p.holdingFee).padStart(10)} | ${p.endName ?? "still open"}`);
  }
  console.log(`  ${list.length} positions: estimated borrow fees ${units(totalEst)}, holding fees actually charged ${units(totalFlat)} (devnet test USDC)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
