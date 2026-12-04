import cors from "@fastify/cors";
import { address, isAddress, type Address } from "@solana/kit";
import { dataRightsJson, executionPrice, healthReport, maxOpenNotionalUsd, sourcePaused, type DataRights, type Env, type Logger, type OutcomeMark, type SizingConfig } from "@solpred/common";
import { findAta, MarketStatus, marketPhase, phaseName, priceFreshness, riskFor, SOURCE_NAMES, tokenAmount, vaultMath, type Protocol } from "@solpred/sdk";
import Fastify, { type FastifyReply } from "fastify";
import { CoSigner, HttpError } from "./cosign";
import type { PriceHistory } from "./history";
import { RateLimits, rateLimitConfig, type Refusal } from "./limits";
import type { accountBatcher, PoolRows } from "./browser-reads";
import type { portfolioReader } from "./portfolio";
import type { MarketTracker, MarketView } from "./tracker";

function bigintJson(_k: string, v: unknown) {
  return typeof v === "bigint" ? v.toString() : v;
}

function addr(v: unknown, name: string): Address {
  if (typeof v !== "string" || !isAddress(v)) throw new HttpError(400, `${name} must be a base58 address`);
  return address(v);
}

function big(v: unknown, name: string): bigint {
  if (typeof v !== "string" && typeof v !== "number") throw new HttpError(400, `${name} is required`);
  try {
    const b = BigInt(v);
    if (b < 0n) throw new Error();
    return b;
  } catch {
    throw new HttpError(400, `${name} must be a non-negative integer (base units)`);
  }
}

function int(v: unknown, name: string): number {
  const n = Number(v);
  if (!Number.isInteger(n)) throw new HttpError(400, `${name} must be an integer`);
  return n;
}

const BOOK_LEVELS = 50;
const STREAM_BUFFER_BYTES = 1 << 20;

function markJson(m: OutcomeMark | undefined, staleReason?: string, sizing?: SizingConfig) {
  if (!m) return null;
  const openPrice = executionPrice("open", m);
  return {
    mark: m.mark,
    rawMark: m.rawMark,
    openPrice,
    closePrice: executionPrice("close", m),
    bestBid: m.bestBid,
    bestAsk: m.bestAsk,
    spread: m.spread,
    bidDepthUsd: Math.round(m.bidDepthUsd),
    tradable: m.tradable && !staleReason,
    openable: m.openable && !staleReason,
    reason: staleReason ?? m.reason ?? null,
    maxOpenNotional: sizing && m.openable && !staleReason ? maxOpenNotionalUsd(m, openPrice, sizing) : null,
    bids: (m.bids ?? []).slice(0, BOOK_LEVELS).map((l) => [Math.round(l.price * 10_000) / 10_000, Math.round(l.size)]),
  };
}

export function marketRisk(cfg: Protocol["configData"], tier: number) {
  try {
    const { insuranceCap: _, ...risk } = riskFor(cfg, tier);
    return risk;
  } catch {
    return null;
  }
}

export function marketJson(v: MarketView, maxAgeSecs: number, nowSecs = Date.now() / 1000, sizing?: SizingConfig, rights?: DataRights, risk?: ReturnType<typeof marketRisk>) {
  const o = v.onchain;
  const paused = rights && sourcePaused(rights, o.source) ? rights.reason : null;
  const fresh = priceFreshness(v.marks?.priceTs, maxAgeSecs, nowSecs);
  const stale = !paused && o.status === MarketStatus.Active && fresh.stale;
  const source = SOURCE_NAMES[o.source] ?? "the source";
  const staleReason = stale ? `no price update from ${source} for ${fresh.ageSecs ?? "?"}s` : undefined;
  return {
    address: v.address,
    source: o.source,
    sourceId: o.sourceId,
    status: phaseName(marketPhase(o, nowSecs)),
    winningOutcome: o.winningOutcome,
    closeTs: o.closeTs,
    reduceOnlyTs: o.reduceOnlyTs,
    settleDeadline: o.settleDeadline,
    createdTs: o.createdTs,
    resolvedTs: o.resolvedTs,
    reserved: o.reserved,
    openInterest: o.openInterest,
    openPositions: o.openPositions,
    riskTier: o.riskTier,
    risk: risk ?? null,
    title: v.info?.title ?? o.sourceId,
    yesLabel: v.info?.yesLabel ?? null,
    noLabel: v.info?.noLabel ?? null,
    sourceStatus: paused ? null : (v.info?.status ?? null),
    url: v.info?.url ?? null,
    apiUrl: paused ? null : (v.info?.apiUrl ?? null),
    group: v.info?.group ?? null,
    priceTs: paused ? null : (v.marks?.priceTs ?? null),
    priceAgeSecs: paused ? null : fresh.ageSecs,
    stale,
    paused,
    yes: paused ? null : markJson(v.marks?.yes, staleReason, sizing),
    no: paused ? null : markJson(v.marks?.no, staleReason, sizing),
    error: paused ? null : (v.error ?? null),
  };
}

export async function createInternalServer(deps: { env: Env; tracker: MarketTracker }) {
  const { env, tracker } = deps;
  const app = Fastify({ logger: false });
  app.setReplySerializer((payload) => JSON.stringify(payload, bigintJson));
  const sizing: SizingConfig = { notionalUsd: env.markNotionalUsd, maxMarkDiscount: env.maxMarkDiscount };
  app.get("/markets", async () => tracker.list().map((v) => marketJson(v, env.quoteTtlSecs, undefined, sizing)));
  return app;
}

export async function createServer(deps: {
  env: Env;
  log: Logger;
  getProtocol: () => Protocol;
  tracker: MarketTracker;
  history: PriceHistory;
  cosigner: CoSigner;
  readPositions: ReturnType<typeof portfolioReader>;
  readPool: () => Promise<PoolRows>;
  readAccounts: ReturnType<typeof accountBatcher>;
  limits?: RateLimits;
  rights: DataRights;
  operator: Address;
  sponsor: Address;
  priceSigner: Address;
}) {
  const { env, tracker, history, cosigner, rights } = deps;
  const pausedView = (v: MarketView | undefined) => !!v && sourcePaused(rights, v.onchain.source);
  const limits = deps.limits ?? new RateLimits(rateLimitConfig());
  const hops = limits.cfg.trustProxyHops;
  const app = Fastify({ logger: false, bodyLimit: 64 * 1024, trustProxy: hops > 0 ? (_address: string, hop: number) => hop < hops : false });
  setInterval(() => limits.prune(), 60_000).unref();
  const refuse = (r: Refusal | null) => {
    if (r) throw new HttpError(429, r.message, { retryAfterSecs: r.retryAfterSecs });
  };
  await app.register(cors, { origin: true });
  app.setReplySerializer((payload) => JSON.stringify(payload, bigintJson));
  app.setErrorHandler((err: Error & { statusCode?: number; details?: unknown }, _req, reply: FastifyReply) => {
    const status = err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500);
    if (status >= 500) deps.log.error("request failed", { err });
    const retry = err instanceof HttpError ? err.details?.retryAfterSecs : undefined;
    if (typeof retry === "number") void reply.header("retry-after", String(retry));
    void reply.status(status).send({ error: err.message, ...(err instanceof HttpError ? err.details : {}) });
  });

  app.get("/health", async () => ({
    ok: true,
    cluster: env.cluster,
    programId: deps.getProtocol().programAddress,
    operator: deps.operator,
    sponsor: deps.sponsor,
    priceSigner: deps.priceSigner,
    markets: tracker.markets.size,
    time: Math.floor(Date.now() / 1000),
    work: healthReport(60_000).work,
  }));

  app.get<{ Querystring: { owner?: string } }>("/positions", async (req) => {
    const owner = addr(req.query.owner, "owner");
    try {
      return await deps.readPositions(owner);
    } catch (err) {
      deps.log.warn("positions RPC read failed", { err });
      throw new HttpError(503, "Open positions are temporarily unavailable. Retrying shortly.", { retryAfterSecs: 4 });
    }
  });

  app.get("/pool", async () => {
    try {
      return await deps.readPool();
    } catch (err) {
      deps.log.warn("pool RPC read failed", { err });
      throw new HttpError(503, "Pool figures are temporarily unavailable. Retrying shortly.", { retryAfterSecs: 4 });
    }
  });

  app.get<{ Querystring: { owner?: string; fresh?: string } }>("/balances", async (req) => {
    const owner = addr(req.query.owner, "owner");
    const protocol = deps.getProtocol();
    const accounts = await Promise.all([findAta(owner, protocol.usdcMint), findAta(owner, protocol.lpMint)]);
    try {
      const [usdc, lp] = await deps.readAccounts(accounts, req.query.fresh === "1");
      return { owner, usdc: usdc ? tokenAmount(usdc) : 0n, lp: lp ? tokenAmount(lp) : 0n };
    } catch (err) {
      deps.log.warn("balance RPC read failed", { err });
      throw new HttpError(503, "Balances are temporarily unavailable. Retrying shortly.", { retryAfterSecs: 4 });
    }
  });

  app.get("/config", async () => {
    const protocol = deps.getProtocol();
    return {
    cluster: env.cluster,
    rpcUrl: env.publicRpcUrl,
    programId: protocol.programAddress,
    usdcMint: protocol.usdcMint,
    lpMint: protocol.lpMint,
    pool: protocol.pool,
    vault: protocol.vault,
    operator: deps.operator,
    sponsor: deps.sponsor,
    priceSigner: deps.priceSigner,
    markNotionalUsd: env.markNotionalUsd,
    maxSpread: env.maxSpread,
    maxMarkDiscount: env.maxMarkDiscount,
    quoteTtlSecs: env.quoteTtlSecs,
    slippageBps: env.slippageBps,
    sources: tracker.sourceNames(),
    features: { reduce: !protocol.configLegacy, lpQuote: !protocol.configLegacy, trading: rights.sources.length === 0 },
    dataRights: dataRightsJson(rights),
    params: protocol.configData,
  };
  });

  const sizing: SizingConfig = { notionalUsd: env.markNotionalUsd, maxMarkDiscount: env.maxMarkDiscount };
  const riskOf = (v: MarketView) => marketRisk(deps.getProtocol().configData, v.onchain.riskTier);
  app.get("/markets", async () => tracker.list().map((v) => marketJson(v, env.quoteTtlSecs, undefined, sizing, rights, riskOf(v))));

  app.get<{ Params: { address: string } }>("/markets/:address", async (req) => {
    const v = tracker.get(addr(req.params.address, "address"));
    if (!v) throw new HttpError(404, "Unknown market");
    return marketJson(v, env.quoteTtlSecs, undefined, sizing, rights, riskOf(v));
  });

  app.get("/marks", async () => {
    const out: Record<string, unknown> = {};
    for (const v of tracker.list()) {
      if (pausedView(v)) {
        out[v.address] = {
          status: phaseName(marketPhase(v.onchain, Date.now() / 1000)),
          priceTs: 0,
          stale: false,
          yes: { mark: null, index: null, tradable: false },
          no: { mark: null, index: null, tradable: false },
          source: { status: null, result: null },
          paused: rights.reason,
        };
        continue;
      }
      if (!v.marks) continue;
      out[v.address] = {
        status: phaseName(marketPhase(v.onchain, Date.now() / 1000)),
        riskTier: v.onchain.riskTier,
        priceTs: v.marks.priceTs,
        stale: v.onchain.status === MarketStatus.Active && priceFreshness(v.marks.priceTs, env.quoteTtlSecs).stale,
        yes: { mark: v.marks.yes.mark, index: v.marks.yes.rawMark, tradable: v.marks.yes.tradable },
        no: { mark: v.marks.no.mark, index: v.marks.no.rawMark, tradable: v.marks.no.tradable },
        source: { status: v.info?.status ?? null, result: v.info?.result ?? null },
      };
    }
    return out;
  });

  app.get<{ Querystring: { market?: string; outcome?: string } }>("/quote", async (req) => {
    const market = addr(req.query.market, "market");
    const outcome = int(req.query.outcome ?? 0, "outcome");
    const v = tracker.get(market);
    if (!v) throw new HttpError(404, "Unknown market");
    if (pausedView(v)) throw new HttpError(409, rights.reason, { paused: true });
    const m = outcome === 0 ? v.marks?.yes : v.marks?.no;
    return { market, outcome, priceTs: v.marks?.priceTs ?? null, ...markJson(m) };
  });

  app.get<{ Querystring: { market?: string; since?: string } }>("/history", async (req) => {
    const market = addr(req.query.market, "market");
    const view = tracker.get(market);
    if (!view) throw new HttpError(404, "Unknown market");
    if (pausedView(view)) throw new HttpError(409, rights.reason, { paused: true });
    const since = req.query.since ? Number(req.query.since) : Date.now() - 24 * 3600 * 1000;
    return history.get(market, since);
  });

  app.get<{ Querystring: { market?: string } }>("/signed-prices", async (req) =>
    cosigner.signedLog.filter((r) => (!req.query.market || r.market === req.query.market) && !(r.market && pausedView(tracker.get(r.market)))),
  );

  app.get("/stream", (req, reply) => {
    refuse(limits.openStream(req.ip));
    req.raw.on("close", () => limits.closeStream(req.ip));
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "access-control-allow-origin": "*",
    });
    const send = (v: MarketView) => {
      if (reply.raw.writableLength > STREAM_BUFFER_BYTES) {
        reply.raw.destroy();
        return;
      }
      reply.raw.write(`data: ${JSON.stringify(marketJson(v, env.quoteTtlSecs, undefined, sizing, rights, riskOf(v)), bigintJson)}\n\n`);
    };
    tracker.on("tick", send);
    const ping = setInterval(() => reply.raw.write(": ping\n\n"), 15_000);
    req.raw.on("close", () => {
      tracker.off("tick", send);
      clearInterval(ping);
    });
  });

  type Body = Record<string, unknown>;
  app.addHook("preHandler", async (req) => {
    const path = req.routeOptions.url ?? "";
    if (req.method === "GET" && path !== "/health") return refuse(limits.read(req.ip));
    if (req.method !== "POST" || !path.startsWith("/tx/")) return;
    if (path === "/tx/submit") return refuse(limits.submit(req.ip));
    if (path === "/tx/faucet") return refuse(limits.faucet(req.ip));
    refuse(limits.transaction(req.ip, path === "/tx/open" ? "open" : "tx"));
  });

  app.post<{ Body: Body }>("/tx/open", async (req) =>
    cosigner.buildOpen({
      owner: addr(req.body?.owner, "owner"),
      market: addr(req.body?.market, "market"),
      outcome: int(req.body?.outcome, "outcome"),
      marginIn: big(req.body?.marginIn, "marginIn"),
      leverageBps: int(req.body?.leverageBps, "leverageBps"),
      maxPrice: req.body?.maxPrice === undefined ? undefined : big(req.body.maxPrice, "maxPrice"),
    }),
  );
  app.post<{ Body: Body }>("/tx/close", async (req) =>
    cosigner.buildClose({
      owner: addr(req.body?.owner, "owner"),
      position: addr(req.body?.position, "position"),
      minPrice: req.body?.minPrice === undefined ? undefined : big(req.body.minPrice, "minPrice"),
    }),
  );
  app.post<{ Body: Body }>("/tx/reduce", async (req) =>
    cosigner.buildReduce({
      owner: addr(req.body?.owner, "owner"),
      position: addr(req.body?.position, "position"),
      shares: big(req.body?.shares, "shares"),
      minPrice: req.body?.minPrice === undefined ? undefined : big(req.body.minPrice, "minPrice"),
    }),
  );
  app.post<{ Body: Body }>("/tx/add-margin", async (req) =>
    cosigner.buildAddMargin({
      owner: addr(req.body?.owner, "owner"),
      position: addr(req.body?.position, "position"),
      amount: big(req.body?.amount, "amount"),
    }),
  );
  app.post<{ Body: Body }>("/tx/faucet", async (req) => {
    const owner = addr(req.body?.owner, "owner");
    const amount = big(req.body?.amount, "amount");
    if (await cosigner.faucetCreatesAccount(owner)) refuse(limits.newWallet());
    return cosigner.buildFaucet({ owner, amount });
  });
  app.get("/lp/quote", async () => cosigner.lpQuoteSummary());

  app.post<{ Body: Body }>("/tx/lp-deposit", async (req) => {
    const owner = addr(req.body?.owner, "owner");
    const amount = big(req.body?.amount, "amount");
    const minShares = req.body?.minShares === undefined ? undefined : big(req.body.minShares, "minShares");
    if (await cosigner.lpDepositCreatesAccount(owner)) refuse(limits.newLpAccount());
    return cosigner.buildLpDeposit({ owner, amount, minShares });
  });
  app.post<{ Body: Body }>("/tx/lp-withdraw", async (req) =>
    cosigner.buildLpWithdraw({
      owner: addr(req.body?.owner, "owner"),
      shares: big(req.body?.shares, "shares"),
      minUsdc: req.body?.minUsdc === undefined ? undefined : big(req.body.minUsdc, "minUsdc"),
    }),
  );
  app.post<{ Body: Body }>("/tx/submit", async (req, reply) => {
    const txId = req.body?.txId;
    const transaction = req.body?.transaction;
    if (typeof txId !== "string" || typeof transaction !== "string") throw new HttpError(400, "txId and transaction are required");
    const result = await cosigner.submit({ txId, transaction });
    if (result.status === "pending") void reply.code(202);
    return result;
  });

  app.get<{ Querystring: { txId?: string } }>("/tx/status", async (req) => {
    const txId = req.query?.txId;
    if (typeof txId !== "string" || txId.length === 0 || txId.length > 100) throw new HttpError(400, "txId is required");
    return cosigner.status(txId);
  });

  return app;
}
