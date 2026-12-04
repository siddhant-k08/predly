import assert from "node:assert/strict";
import { test } from "node:test";

process.env.NEXT_PUBLIC_PRICE_SERVICE_URL = "http://price.test";
const mem = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    localStorage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  },
});
const api = await import("./api");
Object.assign(api.REQUEST_DEADLINES, { readMs: 200, writeMs: 200 });
const pending = await import("./pending-tx");
const stored = () => pending.pendingTxs().map((p) => p.txId);

type Reply = { status: number; body: unknown } | "network" | "silent" | "silent-body";
const aborted = () => new DOMException("The operation was aborted.", "AbortError");
function serve(routes: Record<string, Reply[]>) {
  const seen: string[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
    seen.push(key);
    const r = routes[key]?.shift();
    if (r === "silent") return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(aborted()), { once: true }));
    if (r === "silent-body") {
      const body = new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode('{"txId":'));
          init?.signal?.addEventListener("abort", () => c.error(aborted()), { once: true });
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
    }
    if (!r || r === "network") throw new TypeError("fetch failed");
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return seen;
}
const built = { status: 200, body: { txId: "t1", transaction: "AAA" } };
const sign = async () => "SIGNED";

test("confirmed right away: no pending notice", async () => {
  serve({ "POST /tx/open": [built], "POST /tx/submit": [{ status: 200, body: { txId: "t1", signature: "S1", status: "confirmed" } }] });
  let pending = 0;
  const r = await api.runServerTx(sign, "/tx/open", {}, { onPending: () => pending++ });
  assert.equal(r.signature, "S1");
  assert.equal(pending, 0);
});

test("pending (202) is followed to confirmed", async () => {
  serve({
    "POST /tx/open": [built],
    "POST /tx/submit": [{ status: 202, body: { txId: "t1", signature: "S2", status: "pending" } }],
    "GET /tx/status": [{ status: 200, body: { txId: "t1", status: "pending", signature: "S2" } }, { status: 200, body: { txId: "t1", status: "confirmed", signature: "S2" } }],
  });
  let pending = 0;
  const r = await api.runServerTx(sign, "/tx/open", {}, { onPending: () => pending++ });
  assert.equal(r.signature, "S2");
  assert.equal(pending, 1);
});

test("a dropped submit the server never saw is sent again, once", async () => {
  const seen = serve({
    "POST /tx/open": [built],
    "POST /tx/submit": ["network", { status: 200, body: { txId: "t1", signature: "S3", status: "confirmed" } }],
    "GET /tx/status": [{ status: 200, body: { txId: "t1", status: "unsubmitted" } }],
  });
  const r = await api.runServerTx(sign, "/tx/open", {});
  assert.equal(r.signature, "S3");
  assert.equal(seen.filter((k) => k === "POST /tx/submit").length, 2);
});

test("a dropped submit that failed on chain reports the failure", async () => {
  serve({
    "POST /tx/open": [built],
    "POST /tx/submit": ["network"],
    "GET /tx/status": [{ status: 200, body: { txId: "t1", status: "failed", signature: "S4", error: "Position is not liquidatable" } }],
  });
  await assert.rejects(api.runServerTx(sign, "/tx/open", {}), (e: Error) => e.message === "Position is not liquidatable" && !(e instanceof api.TxUnconfirmedError));
});

test("a transaction the server lost track of is reported as unconfirmed, not failed", async () => {
  serve({ "POST /tx/open": [built], "POST /tx/submit": ["network"], "GET /tx/status": [{ status: 404, body: { error: "Unknown or expired transaction" } }] });
  await assert.rejects(api.runServerTx(sign, "/tx/open", {}), (e: unknown) => e instanceof api.TxUnconfirmedError);
});

test("a definite rejection is not polled", async () => {
  const seen = serve({ "POST /tx/open": [built], "POST /tx/submit": [{ status: 422, body: { error: "Owner signature is invalid" } }] });
  await assert.rejects(api.runServerTx(sign, "/tx/open", {}), (e: Error) => e.message === "Owner signature is invalid");
  assert.ok(!seen.includes("GET /tx/status"));
});

test("a pending transaction is remembered while it is submitted and forgotten once settled", async () => {
  mem.clear();
  let seenDuringSubmit: { txId: string; path: string; signed?: string }[] = [];
  serve({ "POST /tx/open": [built], "POST /tx/submit": [{ status: 200, body: { txId: "t1", signature: "S9", status: "confirmed" } }] });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/tx/submit")) seenDuringSubmit = pending.pendingTxs();
    return realFetch(url, init);
  }) as typeof fetch;
  await api.runServerTx(sign, "/tx/open", {});
  assert.deepEqual(seenDuringSubmit.map(({ txId, path, signed }) => ({ txId, path, signed })), [{ txId: "t1", path: "/tx/open", signed: "SIGNED" }]);
  assert.deepEqual(stored(), []);
});

test("an unknown outcome stays remembered for the next page load; a lost one is dropped", async () => {
  mem.clear();
  serve({ "POST /tx/open": [built], "POST /tx/submit": ["network"], "GET /tx/status": Array.from({ length: 80 }, () => ({ status: 200, body: { txId: "t1", status: "pending", signature: "S7" } })) });
  const realNow = Date.now;
  const realTimeout = globalThis.setTimeout;
  let t = realNow();
  Date.now = () => (t += 5_000);
  globalThis.setTimeout = ((fn: () => void) => realTimeout(fn, 0)) as typeof setTimeout;
  try {
    await assert.rejects(api.runServerTx(sign, "/tx/open", {}), (e: unknown) => e instanceof api.TxUnconfirmedError && !e.lost);
  } finally {
    Date.now = realNow;
    globalThis.setTimeout = realTimeout;
  }
  assert.deepEqual(stored(), ["t1"]);
  serve({ "POST /tx/open": [{ status: 200, body: { txId: "t2", transaction: "AAA" } }], "POST /tx/submit": ["network"], "GET /tx/status": [{ status: 404, body: { error: "Unknown or expired transaction" } }] });
  await assert.rejects(api.runServerTx(sign, "/tx/open", {}), (e: unknown) => e instanceof api.TxUnconfirmedError && e.lost);
  assert.deepEqual(stored(), ["t1"]);
});

test("after a reload, a transaction the server never received is sent again from the stored copy, once", async () => {
  const seen = serve({
    "GET /tx/status": [{ status: 200, body: { txId: "t1", status: "unsubmitted" } }],
    "POST /tx/submit": [{ status: 200, body: { txId: "t1", signature: "S5", status: "confirmed" } }],
  });
  assert.equal(await api.followPendingTx("t1", "SIGNED"), "S5");
  assert.equal(seen.filter((k) => k === "POST /tx/submit").length, 1);
});

test("without a stored copy, a transaction is never sent again", async () => {
  const seen = serve({ "GET /tx/status": [{ status: 200, body: { txId: "t1", status: "unsubmitted" } }, { status: 404, body: { error: "gone" } }] });
  await assert.rejects(api.followPendingTx("t1"), (e: unknown) => e instanceof api.TxUnconfirmedError && e.lost);
  assert.ok(!seen.includes("POST /tx/submit"));
});

test("a gateway timeout after submit is reconciled by ID without opening another trade", async () => {
  const seen = serve({
    "POST /tx/open": [built],
    "POST /tx/submit": [{ status: 504, body: null }],
    "GET /tx/status": [{ status: 200, body: { status: "confirmed", signature: "S1" } }],
  });
  assert.equal((await api.runServerTx(sign, "/tx/open", {})).signature, "S1");
  assert.equal(seen.filter(k => k === "POST /tx/submit").length, 1);
});

test("an explicit pre-broadcast rejection remains actionable", async () => {
  const seen = serve({
    "POST /tx/open": [built],
    "POST /tx/submit": [{ status: 503, body: { submitted: false, error: "Journal unavailable" } }],
  });
  await assert.rejects(api.runServerTx(sign, "/tx/open", {}), /Journal unavailable/);
  assert.ok(!seen.includes("GET /tx/status"));
});

test("an open stays pending on its market until it settles, so a second open there waits", async () => {
  mem.clear();
  let changes = 0;
  const stop = pending.subscribePending(() => changes++);
  serve({ "POST /tx/open": [built], "POST /tx/submit": [{ status: 502, body: null }], "GET /tx/status": Array.from({ length: 80 }, () => ({ status: 200, body: { txId: "t1", status: "pending", signature: "S7" } })) });
  const realNow = Date.now;
  const realTimeout = globalThis.setTimeout;
  let t = realNow();
  Date.now = () => (t += 5_000);
  globalThis.setTimeout = ((fn: () => void) => realTimeout(fn, 0)) as typeof setTimeout;
  try {
    await assert.rejects(api.runServerTx(sign, "/tx/open", { market: "MarketA" }), (e: unknown) => e instanceof api.TxUnconfirmedError && !e.lost);
  } finally {
    Date.now = realNow;
    globalThis.setTimeout = realTimeout;
  }
  assert.equal(pending.pendingOpenOn("MarketA", t), "t1", "a 502 during submit leaves the open being followed");
  assert.equal(pending.pendingOpenOn("MarketB", t), null, "other markets stay open for trading");
  assert.ok(changes >= 1, "the trade panel hears about it");
  pending.forgetPending("t1");
  assert.equal(pending.pendingOpenOn("MarketA", t), null, "once it settles, opening is allowed again");
  stop();
});

test("a build that never answers stops waiting, says so, and leaves nothing to reconcile", async () => {
  const before = stored().length;
  serve({ "POST /tx/open": ["silent"] });
  const started = Date.now();
  await assert.rejects(api.runServerTx(sign, "/tx/open", {}), (e: unknown) => e instanceof api.ApiError && e.status === 0 && /didn't answer in time/.test(e.message));
  assert.ok(Date.now() - started < 2_000);
  assert.equal(stored().length, before);
});

test("a submit that never answers is reconciled by its ID, without sending it twice", async () => {
  const seen = serve({
    "POST /tx/open": [built],
    "POST /tx/submit": ["silent"],
    "GET /tx/status": [{ status: 200, body: { txId: "t1", status: "confirmed", signature: "S7" } }],
  });
  assert.equal((await api.runServerTx(sign, "/tx/open", {})).signature, "S7");
  assert.equal(seen.filter((k) => k === "POST /tx/submit").length, 1);
});

test("a status check that never answers is asked again within the confirmation wait", async () => {
  serve({
    "POST /tx/open": [built],
    "POST /tx/submit": [{ status: 202, body: { txId: "t1", signature: "S8", status: "pending" } }],
    "GET /tx/status": ["silent", { status: 200, body: { txId: "t1", status: "confirmed", signature: "S8" } }],
  });
  assert.equal((await api.runServerTx(sign, "/tx/open", {})).signature, "S8");
});

test("a reply whose body never finishes times out instead of reading as empty", async () => {
  serve({ "GET /markets": ["silent-body"] });
  await assert.rejects(api.getJson(`${api.PRICE_URL}/markets`), (e: unknown) => e instanceof api.ApiError && /didn't answer in time/.test(e.message));
});
