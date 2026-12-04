import assert from "node:assert/strict";
import { test } from "node:test";
import { SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, SolanaError } from "@solana/kit";
import { readableError } from "./errors";

test("an RPC HTTP error reads as what happened, not as a numbered code with a decode command", () => {
  const limited = new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, { headers: new Headers(), message: "Too Many Requests", statusCode: 429 });
  assert.equal(readableError(limited), "The Solana RPC is limiting requests from this network (HTTP 429). Try again in a moment.");
  const down = new SolanaError(SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR, { headers: new Headers(), message: "Bad Gateway", statusCode: 502 });
  assert.equal(readableError(down), "The Solana RPC answered HTTP 502. Try again in a moment.");
  assert.equal(readableError(new Error("Unknown market")), "Unknown market");
  assert.equal(readableError("?"), "This is usually a network hiccup.");
});
