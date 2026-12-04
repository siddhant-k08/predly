import assert from "node:assert/strict";
import { test } from "node:test";
import { createKeyPairSignerFromPrivateKeyBytes, getAddressEncoder } from "@solana/kit";
import { expandHome } from "./env";
import { beatFail, beatOk, beatStart, healthReport, resetBeats, serveHealth, setGauge, workFail, workOk } from "./health";
import { every, loadKeypairSigner } from "./util";

test("a loop is healthy while it keeps starting iterations, and stuck once it stops", () => {
  resetBeats();
  assert.equal(healthReport(60_000, 0).ok, false, "no loop yet: not healthy");
  beatStart("tick", 1_000);
  beatOk("tick", 1_500);
  assert.deepEqual(healthReport(60_000, 2_000), {
    ok: true,
    loops: { tick: { startedAgoMs: 1_000, okAgoMs: 500, lastError: null } },
    work: { ok: true, problems: [] },
  });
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
  try {
    const deadline = Date.now() + 5_000;
    while (n < 3 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 10));
  } finally {
    stop();
  }
  const r = healthReport(60_000);
  assert.equal(r.ok, true);
  assert.ok(n >= 3 && r.loops.loop !== undefined);
});

test("the health endpoint answers 200 while healthy and 503 when stuck", async () => {
  resetBeats();
  beatStart("tick");
  const server = serveHealth(0, 60_000);
  try {
    await new Promise((r) => server.once("listening", r));
    const port = (server.address() as { port: number }).port;
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
    beatStart("tick", Date.now() - 60_001);
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 503);
    assert.equal((await fetch(`http://127.0.0.1:${port}/other`)).status, 404);
  } finally {
    server.close();
  }
});

test("a loop that keeps failing stays alive but reports a work problem", () => {
  resetBeats();
  for (let i = 0; i < 5; i++) {
    beatStart("tick", 1_000 * i);
    beatFail("tick", new Error("rpc 503"), 1_000 * i + 10);
  }
  const r = healthReport(60_000, 5_000);
  assert.equal(r.ok, true, "still alive, so no restart");
  assert.equal(r.work.ok, false);
  assert.match(r.work.problems[0] ?? "", /loop tick failed 5 times in a row, last success never: rpc 503/);
  beatStart("tick", 6_000);
  beatOk("tick", 6_100);
  assert.equal(healthReport(60_000, 6_200).work.ok, true);
});

test("failed work inside a healthy loop is reported, and one success clears it", () => {
  resetBeats();
  beatStart("tick", 0);
  beatOk("tick", 10);
  workOk("settlements", 0);
  workFail("settlements", new Error("custom program error: 0x1771"), 1_000);
  workFail("settlements", new Error("custom program error: 0x1771"), 2_000);
  assert.equal(healthReport(60_000, 3_000).work.ok, true, "two failures are tolerated");
  workFail("settlements", new Error("custom program error: 0x1771"), 3_000);
  const r = healthReport(60_000, 4_000);
  assert.equal(r.ok, true);
  assert.deepEqual(r.work.problems, ["settlements failed 3 times in a row, last success 4s ago: custom program error: 0x1771"]);
  workOk("settlements", 5_000);
  assert.equal(healthReport(60_000, 5_000).work.ok, true);
});

test("an idle worker with nothing to do stays healthy", () => {
  resetBeats();
  beatStart("tick", 0);
  beatOk("tick", 5);
  setGauge("settlement overdue (s)", 0, 0);
  assert.deepEqual(healthReport(60_000, 10).work, { ok: true, problems: [] });
});

test("a gauge over its limit is a problem, with its detail", () => {
  resetBeats();
  beatStart("tick", 0);
  setGauge("settlement overdue (s)", 95, 0, "1 market past its settling deadline");
  assert.deepEqual(healthReport(60_000, 10).work.problems, ["settlement overdue (s) is 95, over the limit of 0 (1 market past its settling deadline)"]);
});

test("the health endpoint keeps answering 200 while work fails, with the problems in the body", async () => {
  resetBeats();
  beatStart("tick");
  for (let i = 0; i < 3; i++) workFail("liquidations", new Error("blockhash not found"));
  const server = serveHealth(0, 60_000);
  try {
    await new Promise((r) => server.once("listening", r));
    const port = (server.address() as { port: number }).port;
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { work: { ok: boolean; problems: string[] } };
    assert.equal(body.work.ok, false);
    assert.match(body.work.problems[0] ?? "", /^liquidations failed 3 times in a row/);
  } finally {
    server.close();
  }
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
