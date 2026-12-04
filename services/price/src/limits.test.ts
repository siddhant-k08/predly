import assert from "node:assert/strict";
import { test } from "node:test";
import { dataRightsFrom, type Logger } from "@solpred/common";
import { DEFAULT_RATE_LIMITS, RateLimits, rateLimitConfig, SlidingWindow } from "./limits";
import { createServer } from "./server";

const OWNER = "11111111111111111111111111111112";

test("a window allows its limit, then says how long to wait", () => {
  const w = new SlidingWindow(2, 60_000);
  assert.equal(w.take("a", 0), 0);
  assert.equal(w.take("a", 10_000), 0);
  assert.equal(w.take("a", 20_000), 40);
  assert.equal(w.take("b", 20_000), 0, "keys are separate");
  assert.equal(w.take("a", 60_001), 0, "the oldest hit has left the window");
  w.prune(200_000);
  assert.equal(w.size(), 0);
});

test("faucet claims are limited per network by hour and day, and a refused claim uses no quota", () => {
  const l = new RateLimits({ ...DEFAULT_RATE_LIMITS, faucetPerIpHour: 2, faucetPerIpDay: 3 });
  const H = 3_600_000;
  assert.equal(l.faucet("1.1.1.1", 0), null);
  assert.equal(l.faucet("1.1.1.1", 1), null);
  const hour = l.faucet("1.1.1.1", 2);
  assert.ok(hour && hour.retryAfterSecs > 3_500 && /Try again in 60 min/.test(hour.message), JSON.stringify(hour));
  assert.equal(l.faucet("2.2.2.2", 3), null, "another network is not affected");
  assert.equal(l.faucet("1.1.1.1", H + 5), null, "the refused claim did not count towards the day");
  const day = l.faucet("1.1.1.1", H + 6);
  assert.ok(day && /for today/.test(day.message));
});

test("new wallets share one budget across every network", () => {
  const l = new RateLimits({ ...DEFAULT_RATE_LIMITS, newWalletsPerHour: 1, newWalletsPerDay: 5 });
  assert.equal(l.newWallet(0), null);
  assert.match(l.newWallet(1)?.message ?? "", /many new wallets/);
});

test("opening positions has its own hourly limit on top of the per-minute one", () => {
  const l = new RateLimits({ ...DEFAULT_RATE_LIMITS, txPerIpMinute: 100, opensPerIpHour: 1 });
  assert.equal(l.transaction("1.1.1.1", "open", 0), null);
  assert.match(l.transaction("1.1.1.1", "open", 1)?.message ?? "", /new positions/);
  assert.equal(l.transaction("1.1.1.1", "tx", 2), null, "closing is still allowed");
});

test("limits come from the environment, with defaults, and reject nonsense", () => {
  assert.deepEqual(rateLimitConfig({}), DEFAULT_RATE_LIMITS);
  assert.equal(rateLimitConfig({ TRUST_PROXY_HOPS: "1", FAUCET_PER_IP_HOUR: "7" }).faucetPerIpHour, 7);
  assert.throws(() => rateLimitConfig({ FAUCET_PER_IP_DAY: "-1" }));
  assert.throws(() => rateLimitConfig({ TX_PER_IP_MINUTE: "lots" }));
});

async function server(opts: { hops: number; faucetPerIpHour?: number; createsAccount?: boolean; lpCreatesAccount?: boolean; readsPerIpMinute?: number }) {
  const quiet = { info() {}, warn() {}, error() {}, debug() {} } as unknown as Logger;
  const cosigner = {
    faucetCreatesAccount: async () => opts.createsAccount ?? false,
    buildFaucet: async () => ({ txId: "t", transaction: "x", expiresAt: 0 }),
    lpDepositCreatesAccount: async () => opts.lpCreatesAccount ?? false,
    buildLpDeposit: async () => ({ txId: "t", transaction: "x", expiresAt: 0 }),
  };
  const limits = new RateLimits({ ...DEFAULT_RATE_LIMITS, trustProxyHops: opts.hops, faucetPerIpHour: opts.faucetPerIpHour ?? 2, newWalletsPerHour: 1, readsPerIpMinute: opts.readsPerIpMinute ?? 600 });
  return createServer({
    env: { markNotionalUsd: 500, maxMarkDiscount: 0.03, quoteTtlSecs: 20 } as never,
    log: quiet,
    getProtocol: () => ({}) as never,
    readPositions: async () => [],
    readPool: async () => {
      throw new Error("the pool is not read in this test");
    },
    readAccounts: async () => [],
    tracker: { list: () => [], get: () => undefined, markets: new Map() } as never,
    rights: dataRightsFrom({ DATA_RIGHTS_PAUSED: "none" }),
    history: {} as never,
    cosigner: cosigner as never,
    operator: OWNER as never,
    sponsor: OWNER as never,
    priceSigner: OWNER as never,
    limits,
  });
}

const claim = (app: Awaited<ReturnType<typeof server>>, remoteAddress: string, forwarded?: string) =>
  app.inject({
    method: "POST",
    url: "/tx/faucet",
    remoteAddress,
    headers: forwarded ? { "x-forwarded-for": forwarded } : {},
    payload: { owner: OWNER, amount: "100000000" },
  });

test("behind the proxy, each client is limited by its own address, and a spoofed one does not help", async () => {
  const app = await server({ hops: 1 });
  assert.equal((await claim(app, "10.0.0.2", "1.2.3.4")).statusCode, 200);
  assert.equal((await claim(app, "10.0.0.2", "6.6.6.6, 1.2.3.4")).statusCode, 200);
  const third = await claim(app, "10.0.0.2", "7.7.7.7, 1.2.3.4");
  assert.equal(third.statusCode, 429);
  assert.ok(Number(third.headers["retry-after"]) > 0);
  assert.match(third.json().error, /Too many faucet claims/);
  assert.equal((await claim(app, "10.0.0.2", "5.6.7.8")).statusCode, 200, "another client behind the same proxy is fine");
});

test("without a trusted proxy the forwarded header is ignored", async () => {
  const app = await server({ hops: 0, faucetPerIpHour: 1 });
  assert.equal((await claim(app, "9.9.9.9", "1.1.1.1")).statusCode, 200);
  assert.equal((await claim(app, "9.9.9.9", "2.2.2.2")).statusCode, 429);
});

test("only claims that create a token account use the new-wallet budget", async () => {
  const fresh = await server({ hops: 0, faucetPerIpHour: 10, createsAccount: true });
  assert.equal((await claim(fresh, "3.3.3.3")).statusCode, 200);
  const second = await claim(fresh, "4.4.4.4");
  assert.equal(second.statusCode, 429);
  assert.match(second.json().error, /new wallets/);
  const known = await server({ hops: 0, faucetPerIpHour: 10, createsAccount: false });
  assert.equal((await claim(known, "3.3.3.3")).statusCode, 200);
  assert.equal((await claim(known, "4.4.4.4")).statusCode, 200);
});

test("on the AWS chain (Caddy, then the supervisor's gateway) the client is the address before both", async () => {
  const app = await server({ hops: 2, faucetPerIpHour: 1 });
  assert.equal((await claim(app, "127.0.0.1", "1.2.3.4, 172.18.0.3")).statusCode, 200);
  assert.equal((await claim(app, "127.0.0.1", "6.6.6.6, 1.2.3.4, 172.18.0.3")).statusCode, 429, "a spoofed first entry is still 1.2.3.4");
  assert.equal((await claim(app, "127.0.0.1", "5.6.7.8, 172.18.0.3")).statusCode, 200);
});

const deposit = (app: Awaited<ReturnType<typeof server>>, remoteAddress: string) =>
  app.inject({ method: "POST", url: "/tx/lp-deposit", remoteAddress, payload: { owner: OWNER, amount: "1000000" } });

test("an LP deposit that would create the owner's LP account draws on the faucet's new-account budget", async () => {
  const fresh = await server({ hops: 0, faucetPerIpHour: 10, createsAccount: true, lpCreatesAccount: true });
  assert.equal((await deposit(fresh, "3.3.3.3")).statusCode, 200);
  const second = await deposit(fresh, "4.4.4.4");
  assert.equal(second.statusCode, 429);
  assert.ok(Number(second.headers["retry-after"]) > 0);
  assert.match(second.json().error, /new accounts/);
  assert.equal((await claim(fresh, "5.5.5.5")).statusCode, 429, "the faucet shares the budget");

  const known = await server({ hops: 0, faucetPerIpHour: 10, lpCreatesAccount: false });
  for (const ip of ["3.3.3.3", "4.4.4.4", "5.5.5.5"]) assert.equal((await deposit(known, ip)).statusCode, 200, "deposits into an existing LP account are not limited");
});

test("reads are limited per network, the health check is not, and a history request for an address that is no market is refused", async () => {
  const app = await server({ hops: 0, readsPerIpMinute: 2 });
  const history = (ip: string) => app.inject({ url: `/history?market=${OWNER}`, remoteAddress: ip });
  const unknown = await history("3.3.3.3");
  assert.equal(unknown.statusCode, 404);
  assert.match(unknown.json().error, /Unknown market/);
  assert.equal((await history("3.3.3.3")).statusCode, 404);
  const third = await history("3.3.3.3");
  assert.equal(third.statusCode, 429);
  assert.ok(Number(third.headers["retry-after"]) > 0);
  assert.equal((await app.inject({ url: "/health", remoteAddress: "3.3.3.3" })).statusCode, 200);
  assert.equal((await history("4.4.4.4")).statusCode, 404, "another network has its own budget");
});

test("streams are capped per network and in all, and a closed stream frees its slot", () => {
  const l = new RateLimits({ ...DEFAULT_RATE_LIMITS, streamsPerIp: 2, streamsTotal: 3 });
  assert.equal(l.openStream("1.1.1.1"), null);
  assert.equal(l.openStream("1.1.1.1"), null);
  assert.match(l.openStream("1.1.1.1")?.message ?? "", /already has 2 open streams/);
  assert.equal(l.openStream("2.2.2.2"), null);
  assert.match(l.openStream("3.3.3.3")?.message ?? "", /as many open streams as it serves/);
  l.closeStream("1.1.1.1");
  assert.equal(l.openStream("3.3.3.3"), null);
  l.closeStream("9.9.9.9");
  assert.match(l.openStream("4.4.4.4")?.message ?? "", /as many open streams/, "closing a stream that never opened frees nothing");
});
