import assert from "node:assert/strict";
import { test } from "node:test";
import { createKeyPairSignerFromPrivateKeyBytes, getAddressEncoder } from "@solana/kit";
import { expandHome } from "./env";
import { beatFail, beatOk, beatStart, healthReport, resetBeats, serveHealth } from "./health";
import { every, loadKeypairSigner } from "./util";

test("a loop is healthy while it keeps starting iterations, and stuck once it stops", () => {
  resetBeats();
  assert.equal(healthReport(60_000, 0).ok, false, "no loop yet: not healthy");
  beatStart("tick", 1_000);
  beatOk("tick", 1_500);
  assert.deepEqual(healthReport(60_000, 2_000), { ok: true, loops: { tick: { startedAgoMs: 1_000, okAgoMs: 500, lastError: null } } });
  beatStart("tick", 3_000);
  beatFail("tick", new Error("rpc 429"), 3_100);
  const r = healthReport(60_000, 4_000);
  assert.equal(r.ok, true);
  assert.equal(r.loops.tick?.lastError, "rpc 429");
  assert.equal(healthReport(60_000, 3_000 + 60_001).ok, false);
});

test("every() records its heartbeats", async () => {
  resetBeats();
  let n = 0;
  const stop = every(10, async () => {
    n += 1;
    if (n === 2) throw new Error("boom");
  }, undefined, "loop");
  await new Promise((r) => setTimeout(r, 60));
  stop();
  const r = healthReport(60_000);
  assert.equal(r.ok, true);
  assert.ok(n >= 3 && r.loops.loop !== undefined);
});

test("the health endpoint answers 200 while healthy and 503 when stuck", async () => {
  resetBeats();
  beatStart("tick");
  const server = serveHealth(0, 50);
  await new Promise((r) => server.once("listening", r));
  const port = (server.address() as { port: number }).port;
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(res.status, 200);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 503);
  assert.equal((await fetch(`http://127.0.0.1:${port}/other`)).status, 404);
  server.close();
});

test("a keypair loads from inline JSON, and errors never echo an inline key", async () => {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const signer = await createKeyPairSignerFromPrivateKeyBytes(seed);
  const json = JSON.stringify([...seed, ...getAddressEncoder().encode(signer.address)]);
  assert.equal(expandHome(json), json, "an inline key is not resolved as a path");
  assert.equal((await loadKeypairSigner(json)).address, signer.address);
  const bad = "[1,2,3,";
  await assert.rejects(loadKeypairSigner(bad), (e: Error) => e.message.includes("(inline JSON)") && !e.message.includes("1,2,3"));
});
