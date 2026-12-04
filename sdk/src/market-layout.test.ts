import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountRole, createNoopSigner, getBase64Encoder, type Address } from "@solana/kit";
import { decodeMarketData, MARKET_SIZE } from "./accounts";
import { findPoolPda, getFreezeClosingSnapshotInstructionAsync, getMarketDecoder, getResolveMarketInstructionAsync } from "./generated";
import fixture from "./fixtures-markets.json";

const markets = fixture.accounts.map((a) => ({ ...a, data: getBase64Encoder().encode(a.base64) }));

test("devnet markets in every earlier layout decode, with the fields added since then at zero", () => {
  assert.deepEqual(markets.map((m) => m.data.length), [209, 225, 234]);
  for (const m of markets) {
    const market = decodeMarketData(m.data);
    assert.equal(market.sourceId, m.sourceId);
    assert.equal(market.frozenBorrowIndex, 0n);
    assert.equal(market.resolvedBorrowIndex, 0n);
    assert.ok(m.data.length < MARKET_SIZE);
  }
});

test("the generated decoder alone cannot read a market written before the borrow-index fields", () => {
  for (const m of markets.filter((x) => x.data.length < 234)) assert.throws(() => getMarketDecoder().decode(m.data));
});

test("a market's bytes past its own size read as zero, as the program's zero-extension leaves them", () => {
  const [first, b074f97] = markets;
  const before = decodeMarketData(b074f97!.data);
  assert.deepEqual(decodeMarketData(new Uint8Array([...b074f97!.data, ...new Uint8Array(MARKET_SIZE - b074f97!.data.length)])), before);
  assert.deepEqual(decodeMarketData(first!.data).sideReserved, [0n, 0n]);
});

test("freeze and resolve send the pool, so the program records the borrow index at those points", async () => {
  const [pool] = await findPoolPda();
  const operator = createNoopSigner("3Sh78xdVUyVwBrqKzb4PGhiofVRxsW2sHYp2AmZtwN69" as Address);
  const market = markets[0]!.address as Address;
  for (const ix of [await getFreezeClosingSnapshotInstructionAsync({ operator, market }), await getResolveMarketInstructionAsync({ operator, market })]) {
    assert.equal(ix.accounts.length, 5);
    assert.equal(ix.accounts[4]!.address, pool);
    assert.equal(ix.accounts[4]!.role, AccountRole.WRITABLE);
  }
});
