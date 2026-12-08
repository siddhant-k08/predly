import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createApi } from "./api";
import { openDb } from "./db";

const dir = mkdtempSync(path.join(tmpdir(), "solpred-read-limit-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("reads from one network are limited per minute with a retry-after, and /health is not counted", async () => {
  const db = await openDb(`sqlite:${path.join(dir, "a.db")}`, "/");
  let t = 1_000_000;
  const app = await createApi(db, { readsPerIpMinute: 3, now: () => t });
  after(() => app.close());

  for (const url of ["/api/events", "/api/stats", "/api/pool/history"]) assert.equal((await app.inject({ url })).statusCode, 200, url);
  for (let i = 0; i < 5; i++) assert.equal((await app.inject({ url: "/health" })).statusCode, 200);

  const refused = await app.inject({ url: "/api/trades" });
  assert.equal(refused.statusCode, 429);
  assert.equal(refused.headers["retry-after"], "60");
  assert.equal(refused.headers["access-control-allow-origin"], undefined, "no Origin was sent");
  assert.deepEqual(refused.json(), { error: "Too many requests from this network. Try again in 60s." });

  const fromApp = await app.inject({ url: "/api/trades", headers: { origin: "https://solana-predictions-perps.vercel.app" } });
  assert.equal(fromApp.statusCode, 429);
  assert.equal(fromApp.headers["access-control-allow-origin"], "https://solana-predictions-perps.vercel.app", "the app can read the refusal");

  t += 60_000;
  assert.equal((await app.inject({ url: "/api/trades" })).statusCode, 200, "the window has moved on");
});

test("behind the two proxies each client network has its own budget; with no trusted proxy the forwarded address is ignored", async () => {
  const db = await openDb(`sqlite:${path.join(dir, "b.db")}`, "/");
  const viaProxies = (client: string) => ({ url: "/api/events", headers: { "x-forwarded-for": `${client}, 172.18.0.3` } });

  const behind = await createApi(db, { readsPerIpMinute: 1, trustProxyHops: 2 });
  after(() => behind.close());
  assert.equal((await behind.inject(viaProxies("203.0.113.7"))).statusCode, 200);
  assert.equal((await behind.inject(viaProxies("203.0.113.7"))).statusCode, 429);
  assert.equal((await behind.inject(viaProxies("198.51.100.4"))).statusCode, 200, "another network is not affected");

  const direct = await createApi(db, { readsPerIpMinute: 1, trustProxyHops: 0 });
  after(() => direct.close());
  assert.equal((await direct.inject(viaProxies("203.0.113.7"))).statusCode, 200);
  assert.equal((await direct.inject(viaProxies("198.51.100.4"))).statusCode, 429, "a client cannot pick its own address");
});
