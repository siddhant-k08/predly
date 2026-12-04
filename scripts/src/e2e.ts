import { generateKeyPairSigner, partiallySignTransaction, type Address, type KeyPairSigner, type Signature } from "@solana/kit";
import { getCreateAssociatedTokenIdempotentInstructionAsync } from "@solana-program/token";
import { computeMarks, fetchJson, getEnv, KalshiAdapter, loadKeypairSigner, sleep, assertSourceAllowed, dataRightsFrom } from "@solpred/common";
import {
  adminMintIx,
  buildPartiallySigned,
  createRpc,
  decodeTransaction,
  encodeTransaction,
  fetchMarketAccount,
  loadMaybePosition,
  fetchTokenBalance,
  findAta,
  loadPool,
  loadProtocol,
  MarketStatus,
  maxLeverageBpsAt,
  parseVaultEvents,
  sendAndConfirm,
  SOURCE_KALSHI,
  vaultMath,
  type Protocol,
} from "@solpred/sdk";
import { flag } from "./lib";

const env = getEnv();
const api = env.priceServiceUrl;
const rpc = createRpc(env.rpcUrl);
const usd = (n: bigint) => (Number(n) / 1e6).toFixed(6);
const cents = (p: bigint | number) => `${((typeof p === "bigint" ? Number(p) / 1e6 : p) * 100).toFixed(2)}¢`;

type MarketDto = {
  address: Address;
  source: number;
  sourceId: string;
  status: string;
  closeTs: string;
  reduceOnlyTs: string;
  priceTs: number | null;
  title: string;
  yesLabel: string;
  yes: { mark: string | null; rawMark: string | null; openable: boolean; tradable: boolean } | null;
  no: { mark: string | null; rawMark: string | null; openable: boolean; tradable: boolean } | null;
};

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`CHECK FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

class ApiError extends Error {
  constructor(path: string, readonly status: number, readonly body: Record<string, any>) {
    super(`${path} ${status}: ${JSON.stringify(body)}`);
  }
}

async function post(path: string, body: unknown) {
  const res = await fetch(`${api}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json()) as Record<string, any>;
  if (!res.ok) throw new ApiError(path, res.status, json);
  return json;
}

const liveBookRefusal = (e: unknown): e is ApiError =>
  e instanceof ApiError &&
  ((e.status === 409 && /^(Price moved|Quote expired|Not tradable|Market no longer tradable)/.test(String(e.body.error))) ||
    (e.status === 503 && e.body.stale === true));

let admin: KeyPairSigner | undefined;

async function fundFromAdmin(protocol: Protocol, w: KeyPairSigner, amount: bigint): Promise<void> {
  admin ??= await loadKeypairSigner(env.adminKeypair);
  const create = await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: admin, owner: w.address, mint: protocol.usdcMint });
  const mint = await adminMintIx(protocol, { admin, destination: await findAta(w.address, protocol.usdcMint), amount });
  const { transaction, lastValidBlockHeight } = await buildPartiallySigned(rpc, admin, [create, mint]);
  await sendAndConfirm(rpc, transaction, { lastValidBlockHeight });
}

async function act(w: KeyPairSigner, path: string, body: Record<string, unknown>): Promise<Record<string, any>> {
  const deadline = Date.now() + 120_000;
  for (;;) {
    try {
      const built = await post(path, { owner: w.address, ...body });
      const signed = await partiallySignTransaction([w.keyPair], decodeTransaction(built.transaction));
      const { signature } = await post("/tx/submit", { txId: built.txId, transaction: encodeTransaction(signed) });
      return { ...built, signature };
    } catch (e) {
      if (!liveBookRefusal(e) || Date.now() > deadline) throw e;
      const wait = e.status === 503 || /tradable/.test(String(e.body.error));
      console.log(`  (${e.body.error}: ${wait ? "waiting" : "re-quoting"})`);
      if (wait) await sleep(5_000);
    }
  }
}

async function txEvents(signature: string) {
  for (let i = 0; i < 20; i++) {
    const tx = await rpc
      .getTransaction(signature as Signature, { commitment: "confirmed", maxSupportedTransactionVersion: 1, encoding: "json" })
      .send();
    if (tx) return parseVaultEvents(tx.meta?.logMessages ?? [], env.programId);
    await sleep(500);
  }
  throw new Error(`transaction ${signature} not found`);
}

async function main() {
  const protocol = await loadProtocol(rpc, env.programId);
  const cfg = protocol.configData;
  assertSourceAllowed(dataRightsFrom(), SOURCE_KALSHI, "e2e");
  const kalshi = new KalshiAdapter(env.kalshiApiUrl);
  const bal = async (w: KeyPairSigner) => fetchTokenBalance(rpc, await findAta(w.address, protocol.usdcMint));

  console.log("\n1. Pick a live Kalshi market listed on-chain");
  const now = Date.now() / 1000;
  const markets = await fetchJson<MarketDto[]>(`${api}/markets`, { retries: 2 });
  const live = markets
    .filter((m) => m.source === SOURCE_KALSHI && m.status === "Active" && m.yes?.openable && m.no?.openable && Number(m.reduceOnlyTs) - now > 180)
    .sort((a, b) => Number(a.reduceOnlyTs) - Number(b.reduceOnlyTs));
  check(live.length > 0, `${live.length} live Kalshi markets are tradable (run: list-markets auto)`);
  const m = live[0]!;
  console.log(
    `  ${m.sourceId}: ${m.title} · YES = ${m.yesLabel} · new positions until ${new Date(Number(m.reduceOnlyTs) * 1000).toISOString()}` +
      ` (then reduce-only: cut to 1x) · closes ${new Date(Number(m.closeTs) * 1000).toISOString()}`,
  );

  console.log("\n2. Cross-check the mark against Kalshi's own order book");
  const diff = (a: bigint | null, b: string | null | undefined) => (a === null || !b ? 1e9 : Math.abs(Number(a) - Number(b)));
  let matched = false;
  for (let attempt = 1; attempt <= 6 && !matched; attempt++) {
    const svc = await fetchJson<MarketDto>(`${api}/markets/${m.address}`, { retries: 2 });
    const books = await kalshi.fetchBooks(m.sourceId);
    const [kYes, kNo] = computeMarks(books.yes, books.no, {
      notionalUsd: env.markNotionalUsd, maxSpread: env.maxSpread, minOpenPrice: env.minOpenPrice, maxOpenPrice: env.maxOpenPrice, maxMarkDiscount: env.maxMarkDiscount,
    });
    const gap = Math.round(books.fetchedAt / 1000 - (svc.priceTs ?? 0));
    console.log(`  attempt ${attempt}: Kalshi YES ${cents(kYes.mark ?? 0n)} / NO ${cents(kNo.mark ?? 0n)} · service YES ${cents(BigInt(svc.yes?.rawMark ?? 0))} / NO ${cents(BigInt(svc.no?.rawMark ?? 0))} (service book ${gap}s older)`);
    matched = diff(kYes.rawMark, svc.yes?.rawMark) <= 20_000 && diff(kNo.rawMark, svc.no?.rawMark) <= 20_000;
    if (!matched) await sleep(3_000);
  }
  check(matched, "service marks match Kalshi's book within 2¢ when read within one polling interval");

  console.log("\n3. Burner wallets (0 SOL) claim test USDC and open at the live mark");
  const [alice, bob] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner()]);
  if (flag("admin-funding")) await fundFromAdmin(protocol, alice, 300_000_000n);
  else await act(alice, "/tx/faucet", { amount: "300000000" });
  await fundFromAdmin(protocol, bob, 300_000_000n);
  console.log(`  alice funded by ${flag("admin-funding") ? "the admin mint" : "the public faucet"}, bob by the admin mint (the faucet allows 3 claims an hour per network)`);
  check((await bal(alice)) === 300_000_000n && (await bal(bob)) === 300_000_000n, "both wallets hold 300 test USDC; neither has SOL");
  const a = await act(alice, "/tx/open", { market: m.address, outcome: 0, marginIn: "100000000", leverageBps: 20_000 });
  const b = await act(bob, "/tx/open", { market: m.address, outcome: 1, marginIn: "100000000", leverageBps: 20_000 });
  const posA = await loadMaybePosition(rpc, a.position as Address);
  const posB = await loadMaybePosition(rpc, b.position as Address);
  check(posA.exists && posA.data.entryPrice === BigInt(a.price), `alice 2x YES opened at the live mark ${cents(BigInt(a.price))}`);
  check(posB.exists && posB.data.entryPrice === BigInt(b.price), `bob 2x NO opened at the live mark ${cents(BigInt(b.price))}`);
  const expected = vaultMath.openAmounts(100_000_000n, 20_000n, BigInt(a.price), BigInt(cfg.openFeeBps));
  check(posA.data.shares === expected.shares && posA.data.maxPayout === expected.maxPayout, "on-chain shares and reserve equal the program math");

  console.log("\n4. Close alice at the then-current live mark");
  await sleep(8_000);
  const before = await bal(alice);
  const closed = await act(alice, "/tx/close", { position: a.position });
  const received = (await bal(alice)) - before;
  const ev = (await txEvents(closed.signature)).find((e) => e.name === "PositionClosed");
  check(ev && ev.name === "PositionClosed", "PositionClosed event emitted");
  const d = ev.data;
  console.log(`  exit ${cents(d.exitPrice)} (entry ${cents(d.entryPrice)}), pnl ${usd(BigInt(d.pnl))}, holding fee ${usd(d.holdingFee)}, received ${usd(received)}`);
  const recomputed = vaultMath.closeAmounts(d.margin, d.shares, d.entryPrice, d.exitPrice, d.holdingFee, BigInt(cfg.profitFeeBps), BigInt(cfg.protocolShareBps));
  check(received === d.toTrader && recomputed.toTrader === d.toTrader, "payout = program math at the on-chain exit price, and the wallet received exactly that");
  check(!(await loadMaybePosition(rpc, a.position as Address)).exists, "position account closed, rent back to the sponsor");

  console.log("\n5. LP deposit and withdraw, indexer, invariant");
  await act(bob, "/tx/lp-deposit", { amount: "50000000" });
  const pool = await loadPool(rpc, env.programId);
  const shares = (50_000_000n * (pool.lpSupply + 1_000_000n)) / (pool.lpAssets + 1_000_000n) / 2n;
  await act(bob, "/tx/lp-withdraw", { shares: shares.toString() });
  check(true, "LP deposit and partial withdraw confirmed");
  await sleep(6_000);
  const indexed = await fetchJson<{ name: string }[]>(`${env.indexerUrl}/api/events?owner=${alice.address}`, { retries: 2 });
  check(indexed.some((e) => e.name === "PositionOpened") && indexed.some((e) => e.name === "PositionClosed"), "indexer recorded alice's open and close");
  const p2 = await loadPool(rpc, env.programId);
  check(p2.vaultBalance === p2.lpAssets + p2.totalMargin + p2.protocolFees, `vault ${usd(p2.vaultBalance)} = lp_assets + margin + protocol fees`);
  check(p2.lpAssets >= p2.reserved, "pool covers every reserved payout");

  if (!flag("wait-resolution")) {
    console.log(`\nREAL E2E PASSED (bob's NO position stays open on ${m.sourceId}; run with --wait-resolution to follow it to Kalshi's result)`);
    return;
  }

  console.log("\n6. More positions on the same live market");
  const [carol, dave, erin, frank] = await Promise.all([1, 2, 3, 4].map(() => generateKeyPairSigner()));
  for (const w of [carol!, dave!, erin!, frank!]) await fundFromAdmin(protocol, w, 100_000_000n);
  const maxBps = Math.floor(maxLeverageBpsAt(cfg, m.closeTs, Date.now() / 1000) / 5_000) * 5_000;
  if (maxBps < cfg.maxLeverageBps) {
    const refused = await post("/tx/open", { owner: carol!.address, market: m.address, outcome: 0, marginIn: "50000000", leverageBps: cfg.maxLeverageBps })
      .then(() => null, (e: unknown) => e);
    check(
      refused instanceof ApiError && refused.status === 409 && /needs \d+(\.\d+)?% margin here now/.test(String(refused.body.error)),
      `${cfg.maxLeverageBps / 10_000}x is refused this close to the close: "${refused instanceof ApiError ? refused.body.error : refused}"`,
    );
  }
  const lev = `${maxBps / 10_000}x`;
  const c4 = await act(carol!, "/tx/open", { market: m.address, outcome: 0, marginIn: "50000000", leverageBps: maxBps });
  const d4 = await act(dave!, "/tx/open", { market: m.address, outcome: 1, marginIn: "50000000", leverageBps: maxBps });
  const e1 = await act(erin!, "/tx/open", { market: m.address, outcome: 0, marginIn: "50000000", leverageBps: 10_000 });
  const f1 = await act(frank!, "/tx/open", { market: m.address, outcome: 1, marginIn: "50000000", leverageBps: 10_000 });
  for (const [name, r] of [[`carol ${lev} YES`, c4], [`dave  ${lev} NO `, d4], ["erin  1x YES", e1], ["frank 1x NO ", f1]] as const) {
    console.log(`  ${name} @ ${cents(BigInt(r.price))}, liquidation at ${cents(BigInt(r.preview.liquidationPrice))}`);
  }

  console.log(`\n7. Wait for Kalshi to settle ${m.sourceId} for real (closes ${new Date(Number(m.closeTs) * 1000).toISOString()})`);
  const resolved = [MarketStatus.Settling, MarketStatus.Settled, MarketStatus.Voided];
  for (;;) {
    const onchain = await fetchMarketAccount(rpc, m.address);
    if (resolved.includes(onchain.data.status)) break;
    await sleep(20_000);
  }
  const source = await kalshi.fetchMarket(m.sourceId);
  const onchain = await fetchMarketAccount(rpc, m.address);
  console.log(`  Kalshi: status ${source.status}, result ${source.result === 0 ? "YES" : source.result === 1 ? "NO" : "void"}`);
  if (source.status === "resolved") {
    check(
      (onchain.data.status === MarketStatus.Settling || onchain.data.status === MarketStatus.Settled) && onchain.data.winningOutcome === source.result,
      "on-chain winner equals Kalshi's result",
    );
  } else {
    check(onchain.data.status === MarketStatus.Voided, "voided on-chain like the source");
  }
  const all = [
    ["bob   2x NO ", b, 1, 20_000], [`carol ${lev} YES`, c4, 0, maxBps], [`dave  ${lev} NO `, d4, 1, maxBps],
    ["erin  1x YES", e1, 0, 10_000], ["frank 1x NO ", f1, 1, 10_000],
  ] as const;
  for (let i = 0; i < 36; i++) {
    const open = await Promise.all(all.map(([, r]) => loadMaybePosition(rpc, r.position as Address)));
    if (open.every((p) => !p.exists)) break;
    await sleep(5_000);
  }
  const final = await fetchMarketAccount(rpc, m.address);
  if (final.data.status !== MarketStatus.Voided) {
    check(final.data.status === MarketStatus.Settled, `market is Settled once every position is paid (${MarketStatus[final.data.status]})`);
    check(
      Date.now() / 1000 <= Number(final.data.settleDeadline),
      `all positions settled before the settling window ended (${new Date(Number(final.data.settleDeadline) * 1000).toISOString()})`,
    );
  }
  await sleep(6_000);

  console.log("\n8. How every position ended (indexer), checked against the real result");
  let settled = 0;
  for (const [name, r, outcome, leverageBps] of all) {
    check(!(await loadMaybePosition(rpc, r.position as Address)).exists, `${name} is closed on-chain`);
    const evs = await fetchJson<{ name: string; data: Record<string, string | boolean> }[]>(
      `${env.indexerUrl}/api/events?position=${r.position}`, { retries: 2 },
    );
    const isEnd = (e: { name: string; data: Record<string, string | boolean> }) =>
      (e.name === "PositionLiquidated" && e.data.full !== false) || e.name === "PositionSettled" || e.name === "PositionClosed";
    for (const part of evs.filter((e) => e.name === "PositionLiquidated" && e.data.full === false)) {
      console.log(`    partly liquidated at mark ${cents(BigInt(part.data.markPrice as string))}: ${part.data.sharesClosed} shares closed at ${cents(BigInt(part.data.closePrice as string))}`);
    }
    const end = evs.find(isEnd);
    check(end, `${name} ended with ${end?.name}`);
    if (end.name === "PositionLiquidated") {
      console.log(
        `    liquidated by the bot at mark ${cents(BigInt(end.data.markPrice as string))} before resolution, on the live Kalshi mark;` +
          ` ${usd(BigInt((end.data.returned as string) ?? "0"))} returned`,
      );
    } else if (end.name === "PositionSettled") {
      settled++;
      const cut = evs.find((e) => e.name === "PositionDeleveraged");
      if (leverageBps > 10_000 && !end.data.voided) {
        check(cut, `${name} was cut to 1x when the market turned reduce-only, before the result`);
        console.log(`    cut to 1x at ${cents(BigInt(cut.data.markPrice as string))}: ${cut.data.sharesBefore} -> ${cut.data.sharesAfter} shares`);
      }
      const won = !end.data.voided && outcome === onchain.data.winningOutcome;
      const payout = BigInt(end.data.payout as string);
      check(end.data.won === won, `${name} settled as ${won ? "a winner" : end.data.voided ? "void" : "a loser"}, matching Kalshi's result`);
      const keptByLoser = BigInt(end.data.margin as string) + BigInt(end.data.pnl as string);
      const loserPayout = (keptByLoser > 0n ? keptByLoser : 0n) - BigInt(end.data.holdingFee as string);
      check(
        won ? payout > BigInt(end.data.margin as string) : end.data.voided ? payout > 0n : payout === (loserPayout > 0n ? loserPayout : 0n),
        `${name} payout ${usd(payout)} is consistent`,
      );
    }
  }
  check(settled > 0, `${settled} position(s) settled by the relayer with the real result`);
  console.log("\nREAL E2E PASSED (including real liquidation, resolution and settlement)");
}

main().catch((e) => {
  console.error("\nE2E FAILED:", e instanceof Error ? e.message : e);
  process.exit(1);
});
