import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, test } from "node:test";
import { fetchJson, Remembered } from "./util";

let hits = new Map<string, number>();
const server = createServer((req, res) => {
  const n = (hits.get(req.url ?? "") ?? 0) + 1;
  hits.set(req.url ?? "", n);
  if (req.url === "/long") return void res.writeHead(429, { "retry-after": "60" }).end();
  if (req.url === "/short" && n === 1) return void res.writeHead(429, { "retry-after": "1" }).end();
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
after(() => server.close());

test("a 429 asking for a long wait comes back at once, so the caller can back off instead of retrying fast", async () => {
  hits = new Map();
  await assert.rejects(fetchJson(`${base}/long`, { retries: 4 }), (e: Error & { status?: number; retryAfterMs?: number }) => e.status === 429 && e.retryAfterMs === 60_000);
  assert.equal(hits.get("/long"), 1);
});

test("a 429 asking for a short wait is waited out, then the request succeeds", async () => {
  hits = new Map();
  const started = Date.now();
  assert.deepEqual(await fetchJson(`${base}/short`, { retries: 2 }), { ok: true });
  assert.ok(Date.now() - started >= 1_000, "waited at least the second the server asked for");
  assert.equal(hits.get("/short"), 2);
});

test("a lookup that failed is not repeated until its miss expires, and a found one is kept", async () => {
  let clock = 0;
  const titles = new Remembered<string>(600_000, () => clock);
  let calls = 0;
  const failing = async () => {
    calls++;
    throw new Error("HTTP 429");
  };
  assert.equal(await titles.get("KXBTCD", failing), undefined);
  assert.equal(await titles.get("KXBTCD", failing), undefined);
  assert.equal(calls, 1);
  clock += 600_000;
  assert.equal(await titles.get("KXBTCD", async () => (calls++, "Bitcoin price Above/below")), "Bitcoin price Above/below");
  assert.equal(await titles.get("KXBTCD", failing), "Bitcoin price Above/below");
  assert.equal(calls, 2);
});
