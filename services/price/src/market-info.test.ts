import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { SourceMarketInfo } from "@solpred/common";
import { MarketStatus } from "@solpred/sdk";
import { finished, INFO_MAX_AGE_MS, MarketInfoStore, needsInfo, tradingEnded } from "./market-info";

const settled = JSON.parse(readFileSync(new URL("./fixtures-settled-market.json", import.meta.url), "utf8")) as { market: string; info: SourceMarketInfo };
const dir = mkdtempSync(path.join(tmpdir(), "solpred-market-info-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const LIVE = [MarketStatus.Active, MarketStatus.ReduceOnly, MarketStatus.Closed, MarketStatus.Settling];
const FINAL = [MarketStatus.Settled, MarketStatus.Voided];

test("only settled and voided markets are finished", () => {
  for (const s of FINAL) assert.equal(finished(s), true, MarketStatus[s]);
  for (const s of LIVE) assert.equal(finished(s), false, MarketStatus[s]);
});

test("a finished market's metadata is fetched once and kept; a market still trading or settling is refreshed every minute", () => {
  const now = 1_796_400_000_000;
  for (const status of FINAL) {
    assert.equal(needsInfo({ status, kept: false }, now), true, "not kept yet: one fetch");
    assert.equal(needsInfo({ status, info: settled.info, infoAt: now - INFO_MAX_AGE_MS * 10, kept: false }, now), true, "fetched while live: once more for its final state");
    assert.equal(needsInfo({ status, info: settled.info, kept: true }, now), false, "kept: no source calls");
  }
  for (const status of LIVE) {
    assert.equal(needsInfo({ status, kept: false }, now), true);
    assert.equal(needsInfo({ status, info: settled.info, infoAt: now - INFO_MAX_AGE_MS, kept: false }, now), false);
    assert.equal(needsInfo({ status, info: settled.info, infoAt: now - INFO_MAX_AGE_MS - 1, kept: false }, now), true);
  }
});

test("kept metadata survives a restart, and a damaged file starts empty", () => {
  const file = path.join(dir, "data", "market-info.json");
  new MarketInfoStore(file).keep(settled.market, settled.info);
  assert.deepEqual(new MarketInfoStore(file).get(settled.market), settled.info);
  writeFileSync(file, "{\"cut off");
  assert.equal(new MarketInfoStore(file).get(settled.market), undefined);
  const memory = new MarketInfoStore();
  memory.keep(settled.market, settled.info);
  assert.deepEqual(memory.get(settled.market), settled.info);
});

test("closes stop once the market's close time passes or the source reports it closed; a halt does not stop them", () => {
  const close = BigInt(settled.info.closeTime);
  const m = { closeTs: close };
  assert.equal(tradingEnded(m, "open", Number(close) - 1), false);
  assert.equal(tradingEnded(m, "open", Number(close)), true);
  for (const status of ["closed", "resolved", "voided"]) assert.equal(tradingEnded(m, status, Number(close) - 600), true, status);
  assert.equal(tradingEnded(m, "paused", Number(close) - 600), false);
  assert.equal(tradingEnded(m, undefined, Number(close) - 600), false, "no source details yet: the close time decides");
});
