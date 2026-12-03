import assert from "node:assert/strict";
import { test } from "node:test";
import * as generated from "./generated";
import { decodeVaultEvent, parseVaultEvents } from "./events";

const discriminators = Object.entries(generated).filter(([k]) => k.endsWith("_EVENT_DISCRIMINATOR")) as [
  string,
  Uint8Array,
][];

const eventName = (constant: string) =>
  constant
    .replace(/_EVENT_DISCRIMINATOR$/, "")
    .toLowerCase()
    .replace(/(^|_)([a-z])/g, (_m, _sep, c: string) => c.toUpperCase());

test("every event in the program's IDL is decoded (none silently dropped)", () => {
  assert.ok(discriminators.length >= 16, "found the generated event discriminators");
  for (const [constant, disc] of discriminators) {
    const bytes = new Uint8Array(disc.length + 2_048);
    bytes.set(disc, 0);
    assert.equal(decodeVaultEvent(bytes)?.name, eventName(constant), constant);
  }
});

test("Phase 1 events are read from a vault transaction's logs, and only from the vault's frame", () => {
  const market = generated.VAULT_PROGRAM_ADDRESS;
  const bytes = generated.getMarketSettledEventEncoder().encode({ market, ts: 1_700_000_000n });
  const line = `Program data: ${Buffer.from(bytes).toString("base64")}`;
  const vault = generated.VAULT_PROGRAM_ADDRESS;
  const other = "11111111111111111111111111111111";
  const logs = [
    `Program ${vault} invoke [1]`,
    line,
    `Program ${other} invoke [2]`,
    line,
    `Program ${other} success`,
    `Program ${vault} success`,
  ];
  const events = parseVaultEvents(logs);
  assert.equal(events.length, 1);
  assert.equal(events[0]!.name, "MarketSettled");
  assert.deepEqual(events[0]!.data, { market, ts: 1_700_000_000n });
});
