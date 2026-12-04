import { generateKeyPairSigner, partiallySignTransaction, type Address, type KeyPairSigner } from "@solana/kit";
import { getEnv, readManualFile, sleep, writeManualFile } from "@solpred/common";
import {
  createMarketIx,
  createRpc,
  decodeTransaction,
  encodeTransaction,
  loadMaybePosition,
  fetchTokenBalance,
  findAta,
  loadPool,
  loadProtocol,
  MarketStatus,
  fetchMarketAccount,
  maxLeverageBpsAt,
  SOURCE_MANUAL,
} from "@solpred/sdk";
import { context, send } from "./lib";

const CLOSES_IN_SECS = 2 * 86_400;
const TOP_LEVERAGE_BPS = 40_000;

const env = getEnv();
const api = env.priceServiceUrl;
const rpc = createRpc(env.rpcUrl);
const usd = (n: bigint) => (Number(n) / 1e6).toFixed(2);

async function post(path: string, body: unknown) {
  const res = await fetch(`${api}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as Record<string, any>;
  if (!res.ok) throw new Error(`${path} ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

async function act(w: KeyPairSigner, path: string, body: Record<string, unknown>): Promise<Record<string, any>> {
  const built = await post(path, { owner: w.address, ...body });
  const signed = await partiallySignTransaction([w.keyPair], decodeTransaction(built.transaction));
  const { signature } = await post("/tx/submit", { txId: built.txId, transaction: encodeTransaction(signed) });
  return { ...built, signature };
}

async function waitFor(label: string, check: () => Promise<boolean>, timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await check()) {
      console.log(`  ✓ ${label} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
      return;
    }
    await sleep(1_000);
  }
  throw new Error(`timed out: ${label}`);
}

function setManual(id: string, patch: Record<string, unknown>) {
  const file = readManualFile(env.manualMarketsFile);
  file[id] = { ...file[id]!, ...patch };
  writeManualFile(env.manualMarketsFile, file);
}

async function main() {
  const { operator } = await context();
  const svcCfg = (await (await fetch(`${api}/config`)).json()) as { sources?: string[] };
  if (!svcCfg.sources?.includes("Test fixture")) {
    throw new Error("the price service is not running with ENABLE_TEST_SOURCE=1 (this test needs the simulated source)");
  }
  const protocol = await loadProtocol(rpc, env.programId);
  const id = `TEST-${Date.now().toString(36).toUpperCase()}`;
  const now = Math.floor(Date.now() / 1000);
  const closeTime = now + CLOSES_IN_SECS;
  const allowed = maxLeverageBpsAt(protocol.configData, closeTime, now);
  if (allowed < TOP_LEVERAGE_BPS) {
    throw new Error(`a market closing in ${CLOSES_IN_SECS / 3_600} h allows ${allowed / 10_000}x under this config, but the scenario opens ${TOP_LEVERAGE_BPS / 10_000}x; nothing was funded`);
  }
  console.log(`\n1. List simulated test market ${id} at YES 0.40`);
  const file = readManualFile(env.manualMarketsFile);
  file[id] = { title: "Simulated test market", price: 0.4, spread: 0.01, depthUsd: 50_000, closeTime, status: "open" };
  writeManualFile(env.manualMarketsFile, file);
  const { instruction, market } = await createMarketIx(protocol, {
    operator, source: SOURCE_MANUAL, sourceId: id, closeTs: BigInt(file[id]!.closeTime), reduceOnlyTs: BigInt(file[id]!.closeTime),
  });
  await send(rpc, operator, [instruction], "create_market");
  await waitFor("price service is marking the market", async () => {
    const r = await fetch(`${api}/markets/${market}`);
    if (!r.ok) return false;
    const m = (await r.json()) as { yes?: { openable: boolean } };
    return !!m.yes?.openable;
  });

  console.log("\n2. Three burner wallets (0 SOL) claim test USDC");
  const [alice, bob, carol] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()]);
  for (const w of [alice, bob, carol]) await act(w, "/tx/faucet", { amount: "300000000" });
  const bal = async (w: KeyPairSigner) => fetchTokenBalance(rpc, await findAta(w.address, protocol.usdcMint));
  console.log(`  ✓ balances ${usd(await bal(alice))} / ${usd(await bal(bob))} / ${usd(await bal(carol))} USDC`);

  console.log("\n3. Open positions");
  const a = await act(alice, "/tx/open", { market, outcome: 0, marginIn: "100000000", leverageBps: TOP_LEVERAGE_BPS });
  console.log(`  ✓ alice 4x YES @ ${Number(a.price) / 1e6}, liq ${Number(a.preview.liquidationPrice) / 1e6}`);
  const b = await act(bob, "/tx/open", { market, outcome: 1, marginIn: "100000000", leverageBps: 20_000 });
  console.log(`  ✓ bob   2x NO  @ ${Number(b.price) / 1e6}, liq ${Number(b.preview.liquidationPrice) / 1e6}`);
  const c = await act(carol, "/tx/open", { market, outcome: 0, marginIn: "50000000", leverageBps: 20_000 });
  console.log(`  ✓ carol 2x YES @ ${Number(c.price) / 1e6}`);

  console.log("\n4. YES rises to 0.46: carol closes in profit");
  setManual(id, { price: 0.46 });
  await waitFor("mark updated", async () => {
    const m = (await (await fetch(`${api}/markets/${market}`)).json()) as { yes: { mark: string } };
    return Number(m.yes.mark) >= 450_000;
  });
  const carolBefore = await bal(carol);
  const cc = await act(carol, "/tx/close", { position: c.position });
  console.log(`  ✓ carol received ${usd((await bal(carol)) - carolBefore)} USDC (pnl ${usd(BigInt(cc.preview.pnl))})`);

  console.log("\n5. YES gaps down to 0.30: the bot liquidates alice");
  const aliceBefore = await bal(alice);
  setManual(id, { price: 0.3 });
  const t0 = Date.now();
  await waitFor("alice's position liquidated", async () => !(await loadMaybePosition(rpc, a.position as Address)).exists, 45_000);
  console.log(`  ✓ price change -> liquidation confirmed in ${((Date.now() - t0) / 1000).toFixed(1)}s; alice got ${usd((await bal(alice)) - aliceBefore)} USDC`);

  console.log("\n6. Source resolves NO: the relayer resolves and settles bob");
  const bobBefore = await bal(bob);
  setManual(id, { status: "resolved", result: 1 });
  await waitFor("market resolved on-chain", async () => {
    const st = (await fetchMarketAccount(rpc, market)).data.status;
    return st === MarketStatus.Settling || st === MarketStatus.Settled;
  }, 60_000);
  await waitFor("bob's position settled", async () => !(await loadMaybePosition(rpc, b.position as Address)).exists, 60_000);
  await waitFor("market Settled once its last position is paid", async () => (await fetchMarketAccount(rpc, market)).data.status === MarketStatus.Settled, 30_000);
  console.log(`  ✓ bob received ${usd((await bal(bob)) - bobBefore)} USDC`);

  console.log("\n7. Pool invariant");
  const pool = await loadPool(rpc, env.programId);
  const sum = pool.lpAssets + pool.totalMargin + pool.protocolFees;
  console.log(`  vault ${usd(pool.vaultBalance)} = lp_assets ${usd(pool.lpAssets)} + margin ${usd(pool.totalMargin)} + protocol ${usd(pool.protocolFees)}`);
  if (pool.vaultBalance !== sum) throw new Error("vault invariant broken");
  if (pool.lpAssets < pool.reserved) throw new Error("pool cannot cover reserves");
  const m = await fetchMarketAccount(rpc, market);
  if (m.data.openPositions !== 0 || m.data.reserved !== 0n) throw new Error("market still has open positions");
  console.log("\nE2E PASSED");
}

main().catch((e) => {
  console.error("\nE2E FAILED:", e instanceof Error ? e.message : e);
  process.exit(1);
});
