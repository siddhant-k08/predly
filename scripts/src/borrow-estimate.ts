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

  console.log(`utilization above ${pct(maxU)}, the highest observed, is unobserved: every estimate below uses only the curve's lowest range`);

  type Seg = { from: bigint; payout: bigint; notional: bigint };
  type Pos = { position: string; market: string; outcome: string; entry: bigint; leverageBps: bigint; margin: bigint; opened: bigint; segments: Seg[]; end: bigint | null; endName: string | null; voided: boolean; charged: bigint };
  const resolvedAt = new Map<string, bigint>();
  for (const r of rows) if (r.name === "MarketResolved" && r.market) resolvedAt.set(r.market, ts(r));
  const positions = new Map<string, Pos>();
  for (const r of rows) {
    if (!r.position) continue;
    if (r.name === "PositionOpened") {
      const entry = big(r.data.entryPrice);
      positions.set(r.position, {
        position: r.position, market: r.market ?? "", outcome: Number(r.data.outcome) === 0 ? "YES" : "NO", entry,
        leverageBps: big(r.data.leverageBps), margin: big(r.data.margin), opened: ts(r),
        segments: [{ from: ts(r), payout: payoutOf(big(r.data.shares), entry), notional: big(r.data.notional) }],
        end: null, endName: null, voided: false, charged: 0n,
      });
      continue;
    }
    const p = positions.get(r.position);
    if (!p) continue;
    p.charged += big(r.data.holdingFee);
    const left = r.name === "PositionReduced" ? r.data.sharesLeft : r.name === "PositionDeleveraged" ? r.data.sharesAfter : r.name === "PositionLiquidated" && r.data.full === false ? r.data.sharesAfter : undefined;
    if (left !== undefined) p.segments.push({ from: ts(r), payout: payoutOf(big(left), p.entry), notional: (big(left) * p.entry) / PRICE_SCALE });
    if (r.name === "PositionClosed" || r.name === "PositionSettled" || (r.name === "PositionLiquidated" && r.data.full !== false)) {
      p.end = ts(r);
      p.endName = r.name;
      p.voided = r.name === "PositionSettled" && r.data.voided === true;
    }
  }
  const flatRate = BigInt(protocol.configData.holdingFeeBpsPerDay);
  const feeEnd = (p: Pos) => {
    const end = p.end ?? now;
    const resolved = p.endName === "PositionSettled" ? resolvedAt.get(p.market) : undefined;
    return resolved !== undefined && resolved < end ? resolved : end;
  };
  const list = [...positions.values()].sort((a, b) => Number(a.opened - b.opened)).map((p) => {
    const end = feeEnd(p);
    let borrow = 0n;
    let flat = 0n;
    p.segments.forEach((s, i) => {
      const next = p.segments[i + 1]?.from ?? end;
      const to = next < end ? next : end;
      if (to <= s.from) return;
      borrow += vaultMath.borrowFee(s.payout, indexOf(to), indexOf(s.from));
      flat += vaultMath.holdingFee(s.notional, flatRate, s.from, to);
    });
    return { p, end, borrow, flat };
  });

  const price = (v: bigint) => (Number(v) / 1e6).toFixed(4);
  const lev = (v: bigint) => `${(Number(v) / 10_000).toFixed(2)}x`;
  const ofMargin = (v: number, m: bigint) => `${((v / Number(m)) * 100).toFixed(6)}%`;
  console.log(`\nfees over the program's own fee periods (devnet test USDC): the current flat fee is ${flatRate} bps a day of notional (margin x leverage); the proposed borrow fee is the curve's rate on reserved payout, estimated`);
  for (const { p, end, borrow, flat } of list) {
    const hours = (Number(end - p.opened) / 3600).toFixed(2);
    const state = p.voided ? "voided: both models refund time fees" : p.endName ?? "still open";
    console.log(`  ${p.position.slice(0, 8)} ${p.outcome.padEnd(3)} entry ${price(p.entry)} ${lev(p.leverageBps).padStart(6)} margin ${units(p.margin).padStart(12)} fee period ${hours.padStart(6)} h | flat fee ${units(flat).padStart(9)} (charged ${units(p.charged).padStart(9)}) | estimated borrow fee ${units(borrow).padStart(9)} | ${state}`);
  }
  const paying = list.filter((x) => !x.p.voided);
  const voided = list.length - paying.length;
  const sum = (f: (x: (typeof list)[number]) => bigint) => paying.reduce((a, x) => a + f(x), 0n);
  const totalFlat = sum((x) => x.flat);
  const totalBorrow = sum((x) => x.borrow);
  const totalCharged = sum((x) => x.p.charged);
  const differ = paying.filter((x) => x.flat !== x.p.charged);
  console.log(`  ${list.length} positions; ${voided} voided (time fees refunded under both models); ${paying.length} kept their fees`);
  console.log(`  fee-keeping positions: the program charged ${units(totalCharged)}; the flat formula over the same periods gives ${units(totalFlat)}; estimated borrow fee ${units(totalBorrow)}${totalFlat > 0n ? `, ${(Number(totalBorrow) / Number(totalFlat)).toFixed(2)}x the flat formula` : ""}`);
  for (const x of differ) console.log(`  charged differs from the formula: ${x.p.position.slice(0, 8)} charged ${units(x.p.charged)}, formula ${units(x.flat)} (${x.p.endName})`);
  if (totalCharged === 0n || totalBorrow === 0n) return;

  const adjusted = paying.map((x) => ({ ...x, borrowAdj: x.flat > 0n ? (Number(x.borrow) * Number(x.p.charged)) / Number(x.flat) : 0 }));
  const k = Number(totalCharged) / adjusted.reduce((a, x) => a + x.borrowAdj, 0);
  const observedRate = Number(observedRates[0] ?? 0n);
  console.log(`\nboth fee bases at the same aggregate revenue, ${units(totalCharged)} devnet test USDC (what the ${paying.length} fee-keeping positions were actually charged), as a share of each position's margin at open:`);
  console.log(`  notional base: the fees actually charged. payout base: the estimated borrow fee scaled to the same total, taking from each position the same fraction of its formula fee that the program actually collected`);
  console.log(`  the payout base raises the same total at ${(observedRate * k).toFixed(3)} bps a day of reserved payout, against ${flatRate} bps a day of notional now (estimate; utilization above ${pct(maxU)} unobserved)`);
  const compared = adjusted.map((x) => {
    const notionalPct = (Number(x.p.charged) / Number(x.p.margin)) * 100;
    const payoutPct = ((x.borrowAdj * k) / Number(x.p.margin)) * 100;
    return { ...x, notionalPct, payoutPct, diff: payoutPct - notionalPct };
  }).sort((a, b) => b.diff - a.diff);
  const verdictOf = (d: number) => (Math.abs(d) < 5e-7 ? "same" : d > 0 ? "pays more" : "pays less");
  for (const x of compared) {
    console.log(`  ${x.p.position.slice(0, 8)} ${x.p.outcome.padEnd(3)} entry ${price(x.p.entry)} ${lev(x.p.leverageBps).padStart(6)} | notional base ${x.notionalPct.toFixed(6).padStart(9)}% | payout base ${x.payoutPct.toFixed(6).padStart(9)}% | ${verdictOf(x.diff)} (${x.diff >= 0 ? "+" : ""}${x.diff.toFixed(6)} points)`);
  }
  const weightedOdds = adjusted.reduce((a, x) => a + Number(x.p.charged) * ((1e6 - Number(x.p.entry)) / Number(x.p.entry)), 0) / Number(totalCharged);
  const more = compared.filter((x) => verdictOf(x.diff) === "pays more").length;
  const less = compared.filter((x) => verdictOf(x.diff) === "pays less").length;
  console.log(`  ${more} pay more and ${less} pay less on the payout base, ${compared.length - more - less} the same; the split falls near an entry price of ${(1 / (1 + weightedOdds)).toFixed(4)}: bought below it pays more, above it pays less`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
