import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { POOL_EVENTS, POSITION_EVENTS } from "./api";

type Idl = { events: { name: string }[]; types: { name: string; type: { fields?: { name: string }[] } }[] };
const idl = JSON.parse(readFileSync(createRequire(import.meta.url).resolve("@solpred/sdk/idl/vault.json"), "utf8")) as Idl;
const fieldsOf = (event: string) => new Set(idl.types.find((t) => t.name === event)?.type.fields?.map((f) => f.name) ?? []);

test("every program event about a trader's position counts in position history and trades", () => {
  const about = idl.events.map((e) => e.name).filter((n) => fieldsOf(n).has("position") && fieldsOf(n).has("owner"));
  assert.ok(about.includes("ClosingProcessed"), "processing at the closing snapshot names the position and its owner");
  assert.deepEqual([...POSITION_EVENTS].sort(), about.sort());
});

test("every program event that carries the pool's state is a point in pool history", () => {
  const carrying = idl.events.map((e) => e.name).filter((n) => fieldsOf(n).has("pool_lp_assets"));
  assert.ok(carrying.length >= 6);
  for (const name of carrying) assert.ok(POOL_EVENTS.includes(name), name);
  assert.ok(!fieldsOf("ClosingProcessed").has("pool_lp_assets"), "ClosingProcessed carries no pool state, so it cannot be a pool history point");
});
