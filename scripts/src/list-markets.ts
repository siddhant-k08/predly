import { fetchEncodedAccount } from "@solana/kit";
import { assertSourceAllowed, beatFail, beatOk, beatStart, computeMarks, dataRightsFrom, KalshiAdapter, marketTimes, reduceOnlyLeadSecs, sleep, sourcePaused, startHealthFromEnv, tierFor, workFail, workOk, type ReduceOnlyLeads, type SourceMarketInfo } from "@solpred/common";
import {
  createMarketIx,
  fetchAllMarkets,
  findMarketAddress,
  loadProtocol,
  MarketStatus,
  SOURCE_KALSHI,
  tiersSet,
} from "@solpred/sdk";
import { arg, context, send } from "./lib";

const MIN_TRADING_SECS = 15 * 60;
const LIST_MIN_PRICE = 0.1;
const LIST_MAX_PRICE = 0.9;

async function listOne(info: SourceMarketInfo, leads: ReduceOnlyLeads, riskTier = 0): Promise<"listed" | "exists" | "skipped"> {
  const { env, rpc, operator } = await context();
  const protocol = await loadProtocol(rpc, env.programId);
  const market = await findMarketAddress(SOURCE_KALSHI, info.sourceId, env.programId);
  if ((await fetchEncodedAccount(rpc, market)).exists) return "exists";
  const { closeTs, reduceOnlyTs } = marketTimes(info.sourceId, info.closeTime, leads);
  if (reduceOnlyTs <= BigInt(Math.floor(Date.now() / 1000) + 60)) {
    console.log(`skip ${info.sourceId}: reduce-only from ${new Date(Number(reduceOnlyTs) * 1000).toISOString()}`);
    return "skipped";
  }
  const { instruction } = await createMarketIx(protocol, {
    operator, source: SOURCE_KALSHI, sourceId: info.sourceId, closeTs, reduceOnlyTs, riskTier,
  });
  await send(rpc, operator, [instruction], `create_market ${info.sourceId} · ${info.title} · YES = ${info.yesLabel} · risk tier ${riskTier}`);
  console.log(
    `  market ${market}  new positions until ${new Date(Number(reduceOnlyTs) * 1000).toISOString()}, closes ${new Date(Number(closeTs) * 1000).toISOString()}`,
  );
  return "listed";
}

async function pickBalanced(k: KalshiAdapter, candidates: SourceMarketInfo[], count: number) {
  const { env, rpc } = await context();
  const tiers = tiersSet((await loadProtocol(rpc, env.programId)).configData);
  const cfg = {
    notionalUsd: env.markNotionalUsd,
    maxSpread: env.maxSpread,
    minOpenPrice: LIST_MIN_PRICE,
    maxOpenPrice: LIST_MAX_PRICE,
    maxMarkDiscount: env.maxMarkDiscount,
  };
  const scored: { info: SourceMarketInfo; dist: number; mark: number; tier: number }[] = [];
  for (const info of candidates.filter((c) => c.status === "open")) {
    try {
      const books = await k.fetchBooks(info.sourceId);
      const [yes, no] = computeMarks(books.yes, books.no, cfg);
      if (!yes.openable || !no.openable || yes.mark === null) continue;
      const p = Number(yes.mark) / 1e6;
      scored.push({ info, dist: Math.abs(p - 0.5), mark: p, tier: tierFor(yes, no, tiers) });
      if (scored.filter((s) => s.dist < 0.15).length >= count) break;
    } catch {
    }
  }
  scored.sort((a, b) => a.dist - b.dist);
  return scored.slice(0, count);
}

function byLikelyBalance(markets: SourceMarketInfo[]): SourceMarketInfo[] {
  const dist = (m: SourceMarketInfo) => {
    if (m.lastYesBid === undefined || m.lastYesAsk === undefined || m.lastYesBid <= 0) return 1;
    return Math.abs((m.lastYesBid + m.lastYesAsk) / 2 - 0.5);
  };
  return [...markets].sort((a, b) => dist(a) - dist(b));
}

async function soonestEvent(k: KalshiAdapter, series: string, leads: ReduceOnlyLeads): Promise<SourceMarketInfo[]> {
  const open = await k.listOpenMarkets({ seriesTicker: series });
  const now = Date.now() / 1000;
  const eligible = open.filter((m) => m.closeTime - reduceOnlyLeadSecs(m.sourceId, leads) - now >= MIN_TRADING_SECS);
  const firstClose = Math.min(...eligible.map((m) => m.closeTime));
  return byLikelyBalance(eligible.filter((m) => m.closeTime === firstClose));
}

async function listedOpen(): Promise<Set<string>> {
  const { env, rpc } = await context();
  const markets = await fetchAllMarkets(rpc, env.programId);
  return new Set(
    markets.filter((m) => m.data.source === SOURCE_KALSHI && m.data.status === MarketStatus.Active).map((m) => m.data.sourceId),
  );
}

function inListingRange(m: SourceMarketInfo): boolean {
  if (m.lastYesBid === undefined || m.lastYesAsk === undefined) return false;
  const mid = (m.lastYesBid + m.lastYesAsk) / 2;
  return mid >= LIST_MIN_PRICE && mid <= LIST_MAX_PRICE;
}

async function syncSeries(k: KalshiAdapter, spec: string, leads: ReduceOnlyLeads) {
  const listed = await listedOpen();
  for (const part of spec.split(",").map((s) => s.trim()).filter(Boolean)) {
    const [series, countStr] = part.split(":");
    const count = Number(countStr ?? 2);
    try {
      const event = await soonestEvent(k, series!, leads);
      if (event.length === 0) {
        console.log(`${series}: no open event with ${MIN_TRADING_SECS / 60}+ minutes of trading left`);
        workOk(`listing ${series}`);
        continue;
      }
      const usable = event.filter((m) => listed.has(m.sourceId) && inListingRange(m)).length;
      if (usable < count) {
        const unlisted = event.filter((m) => !listed.has(m.sourceId));
        const picks = await pickBalanced(k, unlisted.slice(0, count - usable + 6), count - usable);
        for (const p of picks) {
          const r = await listOne(p.info, leads, p.tier);
          if (r !== "exists") console.log(`${series}: ${p.info.sourceId} YES ${p.mark.toFixed(2)} -> ${r}`);
        }
      }
      workOk(`listing ${series}`);
    } catch (e) {
      workFail(`listing ${series}`, e);
      console.error(`${series}: ${(e as Error).message}`);
    }
  }
}

async function main() {
  const [mode] = process.argv.slice(2);
  const { env } = await context();
  const leads: ReduceOnlyLeads = {
    reduceOnlyShortSecs: Number(arg("reduce-only-short", String(env.reduceOnlyShortSecs))),
    reduceOnlyLongSecs: Number(arg("reduce-only-long", String(env.reduceOnlyLongSecs))),
  };
  const rights = dataRightsFrom();
  if (mode === "auto" && sourcePaused(rights, SOURCE_KALSHI)) {
    const watch = Number(arg("watch", "0"));
    console.log(`[${new Date().toISOString()}] Kalshi data is paused, so no markets are discovered or listed: ${rights.reason}`);
    if (!watch) return;
    startHealthFromEnv();
    for (;;) {
      beatStart("sync");
      beatOk("sync");
      await sleep(watch * 1000);
    }
  }
  assertSourceAllowed(rights, SOURCE_KALSHI, "list-markets");
  const k = new KalshiAdapter(env.kalshiApiUrl);

  if (mode === "auto") {
    const spec = arg("series", env.autoListSeries)!;
    const watch = Number(arg("watch", "0"));
    if (watch) startHealthFromEnv();
    for (;;) {
      console.log(`[${new Date().toISOString()}] syncing ${spec}`);
      beatStart("sync");
      try {
        await syncSeries(k, spec, leads);
        beatOk("sync");
      } catch (e) {
        beatFail("sync", e);
        if (!watch) throw e;
        console.error(`  ✗ sync failed, retrying in ${watch}s: ${(e as Error).message}`);
      }
      if (!watch) return;
      await sleep(watch * 1000);
    }
  }

  if (mode === "kalshi") {
    const ticker = arg("ticker");
    if (ticker) {
      console.log(await listOne(await k.fetchMarket(ticker), leads));
      return;
    }
    let event = arg("event");
    const series = arg("series");
    const count = Number(arg("count", "3"));
    const candidates = event
      ? byLikelyBalance(await k.listOpenMarkets({ eventTicker: event }))
      : series
        ? await soonestEvent(k, series, leads)
        : null;
    if (!candidates) throw new Error("pass --ticker, --event or --series");
    event ??= candidates[0]?.group;
    const picks = await pickBalanced(k, candidates.slice(0, count + 6), count);
    if (picks.length === 0) throw new Error(`no liquid, balanced strikes found in ${event}`);
    for (const p of picks) {
      console.log(`${p.info.sourceId}  YES ${p.mark.toFixed(3)}  ${p.info.yesLabel}`);
      await listOne(p.info, leads);
    }
    return;
  }

  console.log(`usage:
  list-markets kalshi --ticker KXBTCD-26DEC0217-T60249.99
  list-markets kalshi --event KXBTCD-26DEC0217 --count 3
  list-markets kalshi --series KXBTCD --count 3
  list-markets auto [--series KXBTCD:2,KXETHD:1,KXSOLD:1] [--watch 300]`);
  process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
