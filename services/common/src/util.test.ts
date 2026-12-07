import assert from "node:assert/strict";
import { test } from "node:test";
import { createLogger, redactSecrets, urlForLogs } from "./util";

const KEYED = "https://devnet.helius-rpc.com/?api-key=not-for-logs";

test("a keyed RPC address is logged as its origin only", () => {
  assert.equal(urlForLogs(KEYED), "https://devnet.helius-rpc.com");
  assert.equal(urlForLogs("http://127.0.0.1:8899"), "http://127.0.0.1:8899");
  assert.equal(urlForLogs("not a url"), "(invalid URL)");
});

test("keys in URL parameters are masked and the rest of the text is kept", () => {
  assert.equal(
    redactSecrets(`{"rpc":"${KEYED}&commitment=confirmed"}`),
    `{"rpc":"https://devnet.helius-rpc.com/?api-key=***&commitment=confirmed"}`,
  );
  assert.equal(redactSecrets("https://rpc.example/?a=1&token=abc"), "https://rpc.example/?a=1&token=***");
  assert.equal(
    redactSecrets("Price moved from 0.6 to 0.591989; request a new quote"),
    "Price moved from 0.6 to 0.591989; request a new quote",
  );
});

test("the service logger never writes a key from a URL", () => {
  const lines: string[] = [];
  const original = console.log;
  console.log = (line: string) => void lines.push(line);
  try {
    createLogger("price").info("price service listening", { rpc: KEYED });
  } finally {
    console.log = original;
  }
  assert.equal(lines.length, 1);
  assert.ok(!lines[0]!.includes("not-for-logs"), lines[0]);
  assert.match(lines[0]!, /api-key=\*\*\*/);
});
