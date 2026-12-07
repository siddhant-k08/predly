import path from "node:path";
import { getBase64Encoder } from "@solana/kit";
import {
  createLogger,
  createSourceRegistry,
  dataRightsFrom,
  getEnv,
  sourcePaused,
  loadKeypairSigner,
  REPO_ROOT,
  urlForLogs,
  workFail,
  workOk,
} from "@solpred/common";
import { createRpc, fetchPositions, loadProtocol } from "@solpred/sdk";
import { accountBatcher, POOL_REFRESH_MS, sharedRead } from "./browser-reads";
import { portfolioReader } from "./portfolio";
import { CoSigner } from "./cosign";
import { PriceHistory } from "./history";
import { createInternalServer, createServer } from "./server";
import { stalePriceProblem } from "./stale";
import { MarketInfoStore } from "./market-info";
import { MarketTracker } from "./tracker";

const log = createLogger("price");

async function main() {
  const env = getEnv();
  const rpc = createRpc(env.rpcUrl, {}, { maxPerSecond: env.rpcMaxRps });
  const priceSigner = await loadKeypairSigner(env.priceSignerKeypair);
  const sponsor = await loadKeypairSigner(env.sponsorKeypair);
  let protocol = await loadProtocol(rpc, env.programId);
  if (protocol.configData.priceSigner !== priceSigner.address) {
    throw new Error(`PRICE_SIGNER_KEYPAIR is ${priceSigner.address} but the program's price signer is ${protocol.configData.priceSigner}`);
  }
  if (sponsor.address === protocol.operator) {
    throw new Error("SPONSOR_KEYPAIR is the operator's key: give the sponsor a key of its own (P1-07)");
  }
  setInterval(() => {
    loadProtocol(rpc, env.programId)
      .then((p) => (protocol = p))
      .catch((e) => log.warn("config refresh failed", { err: e as Error }));
  }, 60_000).unref();
  const getProtocol = () => protocol;

  const history = new PriceHistory(path.join(REPO_ROOT, "data/price-history"));
  const rights = dataRightsFrom();
  const tracker = new MarketTracker(rpc, env, createSourceRegistry(env, rights), history, log, rights, new MarketInfoStore(path.join(REPO_ROOT, "data/market-info.json")));

  const cosigner = new CoSigner(rpc, env, getProtocol, priceSigner, sponsor, tracker, log, path.join(REPO_ROOT, "data"), rights);
  const app = await createServer({
    env,
    log,
    getProtocol,
    tracker,
    history,
    cosigner,
    readPositions: portfolioReader(() => fetchPositions(rpc, {}, env.programId)),
    readPool: sharedRead(async () => {
      const p = getProtocol();
      const { context, value } = await rpc
        .getMultipleAccounts([p.pool, p.lpMint, p.vault], { encoding: "base64", commitment: "confirmed" })
        .send();
      const [pool, lpMint, vault] = value;
      if (!pool || !lpMint) throw new Error(`pool ${p.pool} or LP mint ${p.lpMint} not found`);
      return { slot: context.slot.toString(), pool: pool.data[0], lpMint: lpMint.data[0], vault: vault ? vault.data[0] : null };
    }, POOL_REFRESH_MS),
    readAccounts: accountBatcher(async (accounts) => {
      const { value } = await rpc.getMultipleAccounts(accounts, { encoding: "base64", commitment: "confirmed" }).send();
      return value.map((account) => (account ? getBase64Encoder().encode(account.data[0]) : null));
    }),
    rights,
    operator: protocol.operator,
    sponsor: sponsor.address,
    priceSigner: priceSigner.address,
  });
  await app.listen({ port: env.pricePort, host: "0.0.0.0" });
  const internalPort = Number(process.env.INTERNAL_PORT ?? 0);
  if (internalPort > 0) {
    const internal = await createInternalServer({ env, tracker });
    await internal.listen({ port: internalPort, host: "127.0.0.1" });
  }
  tracker.start();
  const staleAlertSecs = Number(process.env.STALE_ALERT_SECS ?? 300);
  setInterval(() => {
    const problem = stalePriceProblem(tracker.list().filter((v) => !sourcePaused(rights, v.onchain.source)), Date.now() / 1000, staleAlertSecs);
    if (problem) workFail("live prices", problem);
    else workOk("live prices");
  }, 60_000).unref();
  log.info("price service listening", {
    port: env.pricePort,
    cluster: env.cluster,
    rpc: urlForLogs(env.rpcUrl),
    program: protocol.programAddress,
    sources: tracker.sourceNames(),
    operator: protocol.operator,
    sponsor: sponsor.address,
    priceSigner: priceSigner.address,
    pausedSources: rights.sources,
    internalPort: internalPort || null,
  });
}

main().catch((e) => {
  log.error("fatal", { err: e as Error });
  process.exit(1);
});
