import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import { dataRightsFrom } from "@solpred/common";
import { defaultChildren, rpcBudget, Supervisor, type SupervisorOptions } from "./supervise";
import {
  AlertGate,
  forwardedFor,
  healthAction,
  nextQuickExits,
  parseWallets,
  restartDelayMs,
  routeFor,
  webhookBody,
  workProblems,
} from "./supervise-plan";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(cond: () => boolean, ms = 5_000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timed out");
    await sleep(20);
  }
}

function listen(handler: Parameters<typeof createServer>[1]): Promise<{ server: Server; port: number }> {
  const server = createServer(handler);
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r({ server, port: (server.address() as { port: number }).port })));
}

function options(over: Partial<SupervisorOptions>): SupervisorOptions {
  return {
    children: [],
    cwd: process.cwd(),
    upstream: { price: 1, indexer: 1 },
    healthIntervalMs: 60_000,
    healthGraceMs: 0,
    healthFailures: 2,
    stableMs: 60_000,
    restartBaseMs: 10,
    restartMaxMs: 100,
    crashAlertAfter: 3,
    wallets: [],
    lowBalanceLamports: 1_000_000_000n,
    balanceIntervalMs: 60_000,
    getBalance: async () => 0n,
    webhookUrl: null,
    alertRepeatMs: 3_600_000,
    log: () => {},
    release: null,
    ...over,
  };
}

test("one public port: the indexer's API, the supervisor's status, and the price service", () => {
  assert.equal(routeFor("/api/trades?market=x"), "indexer");
  assert.equal(routeFor("/api"), "indexer");
  assert.equal(routeFor("/status"), "status");
  assert.equal(routeFor("/status?x=1"), "status");
  for (const p of ["/", "/health", "/marks", "/tx/open", "/stream", "/apis", "/statusx"]) assert.equal(routeFor(p), "price", p);
});

test("restarts back off while a process keeps exiting soon after starting, and reset after a stable run", () => {
  assert.equal(nextQuickExits(0, 5_000, 60_000), 1);
  assert.equal(nextQuickExits(3, 5_000, 60_000), 4);
  assert.equal(nextQuickExits(3, 60_000, 60_000), 0);
  assert.deepEqual([0, 1, 2, 3, 5, 99].map((n) => restartDelayMs(n, 1_000, 30_000)), [1_000, 2_000, 4_000, 8_000, 30_000, 30_000]);
});

test("health failures count only after the grace period, and restart at the threshold", () => {
  assert.deepEqual(healthAction(0, false, 10_000, 90_000, 4), { failures: 0, restart: false });
  assert.deepEqual(healthAction(2, false, 100_000, 90_000, 4), { failures: 3, restart: false });
  assert.deepEqual(healthAction(3, false, 100_000, 90_000, 4), { failures: 4, restart: true });
  assert.deepEqual(healthAction(3, true, 100_000, 90_000, 4), { failures: 0, restart: false });
});

test("an alert fires when a condition starts, repeats only after the interval, and clears once", () => {
  const g = new AlertGate(1_000);
  assert.equal(g.raise("low:operator", 0), true);
  assert.equal(g.raise("low:operator", 999), false);
  assert.equal(g.raise("low:operator", 1_000), true);
  assert.deepEqual(g.active(), ["low:operator"]);
  assert.equal(g.clear("low:operator"), true);
  assert.equal(g.clear("low:operator"), false);
});

test("wallets, webhook bodies and forwarded addresses", () => {
  assert.deepEqual(parseWallets(" operator=AAA, deployer=BBB ,"), [
    { label: "operator", address: "AAA" },
    { label: "deployer", address: "BBB" },
  ]);
  assert.throws(() => parseWallets("operator"));
  assert.deepEqual(webhookBody("https://discord.com/api/webhooks/1/x", "hi"), { content: "hi" });
  assert.deepEqual(webhookBody("https://hooks.slack.com/services/x", "hi"), { text: "hi" });
  assert.equal(forwardedFor(undefined, "10.0.0.1"), "10.0.0.1");
  assert.equal(forwardedFor("1.2.3.4", "10.0.0.1"), "1.2.3.4, 10.0.0.1");
});

test("a killed process restarts by itself", async () => {
  const sup = new Supervisor(options({ children: [{ name: "worker", command: [process.execPath, "-e", "setInterval(() => {}, 1000)"] }] }));
  sup.start();
  try {
    await until(() => (sup.status().children[0] as { pid: number | null }).pid !== null);
    const first = (sup.status().children[0] as { pid: number }).pid;
    process.kill(first, "SIGKILL");
    await until(() => {
      const c = sup.status().children[0] as { pid: number | null; restarts: number };
      return c.restarts === 1 && c.pid !== null && c.pid !== first;
    });
  } finally {
    await sup.stop();
  }
});

test("a process that stops answering its health check is restarted, with an alert", async () => {
  const script = `let n = 0; require("http").createServer((q, s) => { n += 1; s.writeHead(n <= 2 ? 200 : 503).end(); }).listen(Number(process.env.P), "127.0.0.1");`;
  const { server, port } = await listen(() => {});
  server.close();
  const sup = new Supervisor(
    options({
      children: [{ name: "svc", command: [process.execPath, "-e", script], env: { P: String(port) }, health: `http://127.0.0.1:${port}/health` }],
      healthIntervalMs: 40,
    }),
  );
  sup.start();
  try {
    await until(() => (sup.status().children[0] as { restarts: number }).restarts >= 1);
    assert.ok(sup.sentAlerts.some((a) => a.startsWith("ALERT svc failed 2 health checks")), sup.sentAlerts.join("\n"));
  } finally {
    await sup.stop();
  }
});

test("work problems are read from a health body only when it says work is not ok", () => {
  assert.deepEqual(workProblems({ ok: true, work: { ok: false, problems: ["settlements failed 3 times in a row", 7] } }), [
    "settlements failed 3 times in a row",
  ]);
  assert.deepEqual(workProblems({ ok: true, work: { ok: true, problems: [] } }), []);
  assert.deepEqual(workProblems({ ok: true }), []);
  assert.deepEqual(workProblems(null), []);
});

test("failing work raises an alert without a restart, and its recovery is announced once", async () => {
  const script = `let n = 0; require("http").createServer((q, s) => { n += 1; const bad = n <= 3; s.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, work: { ok: !bad, problems: bad ? ["settlement overdue (s) is 95, over the limit of 0"] : [] } })); }).listen(Number(process.env.P), "127.0.0.1");`;
  const { server, port } = await listen(() => {});
  server.close();
  const sup = new Supervisor(
    options({
      children: [{ name: "relayer", command: [process.execPath, "-e", script], env: { P: String(port) }, health: `http://127.0.0.1:${port}/health` }],
      healthIntervalMs: 40,
      healthGraceMs: 10_000,
    }),
  );
  sup.start();
  try {
    await until(() => sup.sentAlerts.some((a) => a.startsWith("RECOVERED relayer is doing its work again")));
    const alerts = sup.sentAlerts.filter((a) => a.startsWith("ALERT relayer is failing at its work"));
    assert.equal(alerts.length, 1, sup.sentAlerts.join("\n"));
    assert.match(alerts[0] ?? "", /settlement overdue \(s\) is 95/);
    assert.equal((sup.status().children[0] as { restarts: number }).restarts, 0);
    assert.deepEqual((sup.status().children[0] as { work: string[] }).work, []);
  } finally {
    await sup.stop();
  }
});

test("a low wallet balance alerts once through the webhook, and its recovery once", async () => {
  const posts: unknown[] = [];
  const hook = await listen((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      posts.push(JSON.parse(body));
      res.writeHead(204).end();
    });
  });
  let lamports = 400_000_000n;
  const sup = new Supervisor(
    options({
      wallets: [{ label: "operator", address: "Op111" }],
      getBalance: async () => lamports,
      webhookUrl: `http://127.0.0.1:${hook.port}/hook`,
    }),
  );
  try {
    await sup.checkWallets();
    await sup.checkWallets();
    assert.deepEqual(posts, [{ text: "solpred: ALERT operator wallet Op111 holds 0.400 SOL, below 1.000 SOL" }]);
    assert.equal((sup.status().wallets[0] as { low: boolean }).low, true);
    lamports = 2_000_000_000n;
    await sup.checkWallets();
    await sup.checkWallets();
    assert.equal(posts.length, 2);
    assert.deepEqual(posts[1], { text: "solpred: RECOVERED operator wallet holds 2.000 SOL again" });
  } finally {
    hook.server.close();
  }
});

test("the public port proxies to the right process and reports status", async () => {
  const seen: { who: string; url: string; xff: string | undefined }[] = [];
  const fake = (who: string) =>
    listen((req, res) => {
      seen.push({ who, url: req.url ?? "", xff: req.headers["x-forwarded-for"] as string | undefined });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ who }));
    });
  const price = await fake("price");
  const indexer = await fake("indexer");
  const sup = new Supervisor(options({ upstream: { price: price.port, indexer: indexer.port } }));
  const server = sup.serve(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  try {
    assert.deepEqual(await (await fetch(`${base}/api/trades?limit=5`)).json(), { who: "indexer" });
    assert.deepEqual(await (await fetch(`${base}/marks`, { headers: { "x-forwarded-for": "1.2.3.4" } })).json(), { who: "price" });
    assert.deepEqual(seen.map((s) => [s.who, s.url]), [["indexer", "/api/trades?limit=5"], ["price", "/marks"]]);
    assert.match(seen[1]?.xff ?? "", /^1\.2\.3\.4, (::ffff:)?127\.0\.0\.1$/);
    const status = await fetch(`${base}/status`);
    assert.equal(status.status, 200);
    assert.equal(((await status.json()) as { ok: boolean }).ok, true);
  } finally {
    server.close();
    price.server.close();
    indexer.server.close();
  }
});

test("status names the commit the backend was built from", () => {
  assert.equal(new Supervisor(options({ release: "f5e84e03b3200633c31c8a25af8053e4cf7f23c0" })).status().release, "f5e84e03b3200633c31c8a25af8053e4cf7f23c0");
  assert.equal(new Supervisor(options({})).status().release, null);
});

test("the book recorder runs, with the price service's loopback port, only while Kalshi data is allowed", () => {
  const paused = defaultChildren(dataRightsFrom({}));
  assert.ok(!paused.some((c) => c.name === "tradability"), "the default pauses Kalshi, so no recorder");
  assert.equal(paused.find((c) => c.name === "price")?.env?.INTERNAL_PORT, undefined);
  const allowed = defaultChildren(dataRightsFrom({ DATA_RIGHTS_PAUSED: "none" }));
  assert.ok(allowed.some((c) => c.name === "tradability"));
  assert.equal(allowed.find((c) => c.name === "price")?.env?.INTERNAL_PORT, "8789");
});

test("the backend's RPC budget is split between its services and never adds up to more than the total", () => {
  for (const total of [10, 25]) {
    const children = defaultChildren(dataRightsFrom({ DATA_RIGHTS_PAUSED: "none" }), total);
    const shares = children.map((c) => Number(c.env?.RPC_MAX_RPS ?? 0));
    for (const c of children.filter((c) => c.name !== "tradability")) assert.ok(Number(c.env?.RPC_MAX_RPS) > 0, `${c.name} has a budget`);
    const sum = shares.reduce((a, b) => a + b, 0) + Number(rpcBudget("supervisor", total));
    assert.ok(sum <= total + 1e-9 && sum >= total - 0.05, `${sum} of ${total}`);
  }
});
