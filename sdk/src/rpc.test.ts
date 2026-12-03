import assert from "node:assert/strict";
import { test } from "node:test";
import { SolanaError, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, type RpcTransport } from "@solana/kit";
import { retryDelayMs, withRetries } from "./tx";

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
