import assert from "node:assert/strict";
import { test } from "node:test";
import { SolanaError, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, type RpcTransport } from "@solana/kit";
import { retryDelayMs, RpcGate, withRetries } from "./tx";

const httpError = (statusCode: number, headers: Record<string, string> = {}) =>
  new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, {
    headers: new Headers(headers),
    message: "HTTP error",
    statusCode,
  });

function flaky(errors: unknown[]) {
  let calls = 0;
  const transport = (async () => {
    calls++;
    const e = errors.shift();
    if (e !== undefined) throw e;
    return { jsonrpc: "2.0", id: 1, result: "ok" };
  }) as unknown as RpcTransport;
  return { transport, calls: () => calls };
}

const fast = { baseDelayMs: 1, maxDelayMs: 5 };

function silent(answersOnCall = Infinity) {
  let calls = 0;
  const transport = ((config: { signal?: AbortSignal }) => {
    calls++;
    if (calls >= answersOnCall) return Promise.resolve({ jsonrpc: "2.0", id: 1, result: "ok" });
    return new Promise((_, reject) => config.signal?.addEventListener("abort", () => reject(config.signal!.reason)));
  }) as unknown as RpcTransport;
  return { transport, calls: () => calls };
}

test("a request that never answers fails at its timeout instead of hanging", async () => {
  const { transport, calls } = silent();
  const started = Date.now();
  await assert.rejects(withRetries(transport, { ...fast, retries: 0, timeoutMs: 50 })({ payload: {} }), (e) =>
    e instanceof DOMException && e.name === "TimeoutError",
  );
  assert.ok(Date.now() - started < 2_000);
  assert.equal(calls(), 1);
});

test("a timed-out request is retried like a dropped connection", async () => {
  const { transport, calls } = silent(2);
  const res = await withRetries(transport, { ...fast, timeoutMs: 50 })({ payload: {} });
  assert.deepEqual(res, { jsonrpc: "2.0", id: 1, result: "ok" });
  assert.equal(calls(), 2);
});

test("rate limits, gateway errors and dropped connections are retried", async () => {
  const { transport, calls } = flaky([httpError(429), httpError(503), new TypeError("fetch failed")]);
  const res = await withRetries(transport, fast)({ payload: {} });
  assert.deepEqual(res, { jsonrpc: "2.0", id: 1, result: "ok" });
  assert.equal(calls(), 4);
});

test("other HTTP errors are not retried", async () => {
  const { transport, calls } = flaky([httpError(400)]);
  await assert.rejects(withRetries(transport, fast)({ payload: {} }), (e) =>
    e instanceof SolanaError && e.context.statusCode === 400,
  );
  assert.equal(calls(), 1);
});

test("non-network errors are not retried", async () => {
  const { transport, calls } = flaky([new Error("bad payload")]);
  await assert.rejects(withRetries(transport, fast)({ payload: {} }), /bad payload/);
  assert.equal(calls(), 1);
});

test("gives up after the retry budget and surfaces the last error", async () => {
  const { transport, calls } = flaky(Array.from({ length: 10 }, () => httpError(429)));
  await assert.rejects(withRetries(transport, { ...fast, retries: 3 })({ payload: {} }), (e) =>
    e instanceof SolanaError && e.context.statusCode === 429,
  );
  assert.equal(calls(), 4);
});

test("an aborted request is not retried", async () => {
  const { transport, calls } = flaky([new TypeError("fetch failed")]);
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(withRetries(transport, fast)({ payload: {}, signal: ac.signal }), TypeError);
  assert.equal(calls(), 1);
});

test("backoff doubles per attempt, is capped, and honours Retry-After", () => {
  const opts = { retries: 6, baseDelayMs: 500, maxDelayMs: 8_000 };
  for (let attempt = 0; attempt < 6; attempt++) {
    const d = retryDelayMs(httpError(429), attempt, opts)!;
    const full = Math.min(8_000, 500 * 2 ** attempt);
    assert.ok(d >= full / 2 && d <= full, `attempt ${attempt}: ${d}ms within [${full / 2}, ${full}]`);
  }
  assert.equal(retryDelayMs(httpError(429), 6, opts), null);
  assert.equal(retryDelayMs(httpError(429, { "retry-after": "3" }), 0, opts), 3_000);
  assert.equal(retryDelayMs(httpError(429, { "retry-after": "60" }), 0, opts), 8_000);
});

test("a 429 pauses every request through the same gate, and nothing is sent until the pause ends", async () => {
  const gate = new RpcGate({ maxPerSecond: 0, maxCooldownMs: 300, maxWaitMs: 2_000 });
  const sent: number[] = [];
  let first = true;
  const transport = (async () => {
    sent.push(Date.now());
    if (first) {
      first = false;
      throw httpError(429);
    }
    return { jsonrpc: "2.0", id: 1, result: "ok" };
  }) as unknown as RpcTransport;
  const rpc = withRetries(transport, fast, gate);
  const start = Date.now();
  const a = rpc({ payload: {} });
  await new Promise((r) => setTimeout(r, 20));
  const b = rpc({ payload: {} });
  await Promise.all([a, b]);
  assert.equal(sent.length, 3, "the 429, then one send each");
  assert.ok(sent[1]! - start >= 280 && sent[2]! - start >= 280, "both waited out the shared pause instead of retrying at once");
});

test("a pause longer than the wait limit fails requests at once without sending them", async () => {
  const gate = new RpcGate({ maxPerSecond: 0, maxCooldownMs: 60_000, maxWaitMs: 1_000 });
  const { transport, calls } = flaky([httpError(429, { "retry-after": "120" })]);
  const rpc = withRetries(transport, fast, gate);
  const limitedFast = (e: unknown) => e instanceof SolanaError && e.context.statusCode === 429;
  await assert.rejects(rpc({ payload: {} }), limitedFast);
  await assert.rejects(rpc({ payload: {} }), limitedFast);
  assert.equal(calls(), 1, "only the first request reached the RPC");
  assert.ok(gate.pausedForMs() > 59_000, "Retry-After is honoured up to the 60 s cap");
});

test("requests through a gate are spaced to its rate", async () => {
  const gate = new RpcGate({ maxPerSecond: 20 });
  const { transport } = flaky([]);
  const rpc = withRetries(transport, fast, gate);
  const start = Date.now();
  for (let i = 0; i < 5; i++) await rpc({ payload: {} });
  assert.ok(Date.now() - start >= 195, "five requests at 20 a second take at least 200 ms");
});

test("repeated 429s lengthen the pause, and a quiet minute resets it", () => {
  let clock = 0;
  const gate = new RpcGate({ maxCooldownMs: 60_000 }, () => clock);
  const pauses: number[] = [];
  for (let i = 0; i < 4; i++) {
    gate.limited();
    pauses.push(gate.pausedForMs());
    clock += gate.pausedForMs();
  }
  pauses.forEach((p, i) => assert.ok(p >= 750 * 2 ** i && p <= 1_250 * 2 ** i, `strike ${i + 1}: ${p} ms`));
  clock += 61_000;
  gate.limited();
  assert.ok(gate.pausedForMs() <= 1_250, "after a quiet minute the pause starts small again");
  gate.limited(30_000);
  assert.ok(gate.pausedForMs() >= 30_000, "Retry-After wins when it asks for longer");
});
