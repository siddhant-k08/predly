import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Address } from "@solana/kit";
import { computeMarks, dataRightsFrom, type Logger } from "@solpred/common";
import { MarketStatus, SOURCE_KALSHI, type Market } from "@solpred/sdk";
import { CoSigner, HttpError } from "./cosign";
import { createInternalServer, createServer, marketJson } from "./server";
import type { MarketView } from "./tracker";

const markCfg = { notionalUsd: 500, maxSpread: 0.04, minOpenPrice: 0.02, maxOpenPrice: 0.98, maxMarkDiscount: 0.03 };
const [yes, no] = computeMarks([{ price: 0.5, size: 5_000 }], [{ price: 0.48, size: 5_000 }], markCfg);
const PAUSED = dataRightsFrom({});
const LIFTED = dataRightsFrom({ DATA_RIGHTS_PAUSED: "none" });
const MARKET = "So11111111111111111111111111111111111111112" as Address;
const POOL = "SysvarRent111111111111111111111111111111111" as Address;
const OWNER = "Vote111111111111111111111111111111111111111" as Address;
const now = Math.floor(Date.now() / 1000);
const quiet = { info() {}, warn() {}, error() {}, debug() {} } as unknown as Logger;
const env = { markNotionalUsd: 500, maxMarkDiscount: 0.03, quoteTtlSecs: 20, cluster: "localnet" } as never;

const v: MarketView = {
  address: MARKET,
  onchain: {
    source: SOURCE_KALSHI,
    sourceId: "KXTEST-1",
    status: MarketStatus.Active,
    closeTs: BigInt(now + 7_200),
    reduceOnlyTs: BigInt(now + 3_600),
    openPositions: 2,
    reserved: 123n,
  } as unknown as Market,
  marks: { yes, no, priceTs: now, fetchedAt: now * 1000 },
  info: { title: "Test market", status: "active", url: "https://example.com/m", apiUrl: "https://example.com/api/m" } as never,
};
const tracker = {
  list: () => [v],
  get: (a: string) => (a === MARKET ? v : undefined),
  markets: new Map([[MARKET, v]]),
  sourceNames: () => ["Kalshi"],
};

test("a paused source's market shows no prices, keeps its on-chain record and says why", () => {
  const m = marketJson(v, 20, now, { notionalUsd: 500, maxMarkDiscount: 0.03 }, PAUSED);
  assert.equal(m.paused, PAUSED.reason);
  assert.equal(m.yes, null);
  assert.equal(m.no, null);
  assert.equal(m.priceTs, null);
  assert.equal(m.apiUrl, null);
  assert.equal(m.sourceStatus, null);
  assert.equal(m.stale, false);
  assert.equal(m.title, "Test market");
  assert.equal(m.openPositions, 2);
  assert.equal(m.url, "https://example.com/m");
  const lifted = marketJson(v, 20, now, { notionalUsd: 500, maxMarkDiscount: 0.03 }, LIFTED);
  assert.equal(lifted.paused, null);
  assert.equal(lifted.yes?.openable, true);
});

test("the public API withholds paused prices and quotes; the loopback feed keeps them", async () => {
  const app = await createServer({
    env,
    log: quiet,
    getProtocol: () => ({ programAddress: POOL, usdcMint: POOL, lpMint: POOL, pool: POOL, vault: POOL, configLegacy: false, configData: {} }) as never,
    readPositions: async () => [],
    readPool: async () => {
      throw new Error("the pool is not read in this test");
    },
    readAccounts: async () => [],
    tracker: tracker as never,
    history: { get: () => [{ t: now, yes: 0.5, no: 0.5 }] } as never,
    cosigner: { signedLog: [{ kind: "open", market: MARKET, price: "500000" }, { kind: "lp_deposit", market: POOL, price: "1" }] } as never,
    rights: PAUSED,
    operator: OWNER,
    sponsor: OWNER,
    priceSigner: OWNER,
  });
  const markets = (await app.inject({ url: "/markets" })).json();
  assert.equal(markets[0].paused, PAUSED.reason);
  assert.equal(markets[0].yes, null);
  const quote = await app.inject({ url: `/quote?market=${MARKET}&outcome=0` });
  assert.equal(quote.statusCode, 409);
  assert.equal(quote.json().error, PAUSED.reason);
  assert.equal((await app.inject({ url: `/history?market=${MARKET}` })).statusCode, 409);
  assert.deepEqual((await app.inject({ url: "/signed-prices" })).json().map((r: { kind: string }) => r.kind), ["lp_deposit"]);
  const marks = (await app.inject({ url: "/marks" })).json();
  assert.equal(marks[MARKET].paused, PAUSED.reason);
  assert.equal(marks[MARKET].yes.mark, null);
  const config = (await app.inject({ url: "/config" })).json();
  assert.deepEqual(config.dataRights, { paused: true, sources: ["Kalshi"], reason: PAUSED.reason });
  assert.equal(config.features.trading, false);
  const internal = await createInternalServer({ env, tracker: tracker as never });
  const full = (await internal.inject({ url: "/markets" })).json();
  assert.equal(full[0].paused, null);
  assert.equal(full[0].yes.openable, true);
});

test("the cosigner refuses quoted trades on a paused market before pricing them", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "cosign-"));
  const protocol = { configData: { maxLeverageBps: 40_000, minMargin: 1_000_000n } };
  const cosigner = new CoSigner(null as never, env, () => protocol as never, null as never, null as never, tracker as never, quiet, dir, PAUSED);
  await assert.rejects(
    cosigner.buildOpen({ owner: OWNER, market: MARKET, outcome: 0, marginIn: 10_000_000n, leverageBps: 20_000 }),
    (e: unknown) => e instanceof HttpError && e.statusCode === 409 && e.message === PAUSED.reason,
  );
});
