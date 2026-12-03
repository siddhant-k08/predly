import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPairSigner, getAddressDecoder, getAddressEncoder, verifySignature, type Address } from "@solana/kit";
import { ED25519_PROGRAM_ADDRESS, QUOTE_OPEN, quoteMessage, signQuote, type PriceQuote } from "./quote";

const addr = (byte: number) => getAddressDecoder().decode(new Uint8Array(32).fill(byte)) as Address;
const hex = (b: ArrayLike<number>) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

const QUOTE: PriceQuote = {
  program: addr(1),
  action: QUOTE_OPEN,
  owner: addr(2),
  market: addr(3),
  position: addr(4),
  outcome: 1,
  price: 412_500n,
  maxSize: 400_000_000n,
  priceTs: 1_764_720_000n,
  expiry: 1_764_720_015n,
};

test("the quote message golden bytes match the program", () => {
  const expected =
    "736f6c707265643a71756f74653a7631" +
    "01".repeat(32) +
    "00" +
    "02".repeat(32) +
    "03".repeat(32) +
    "04".repeat(32) +
    "01" +
    "544b060000000000" +
    "0084d71700000000" +
    "807d2f6900000000" +
    "8f7d2f6900000000";
  assert.equal(hex(quoteMessage(QUOTE)), expected);
  assert.equal(quoteMessage(QUOTE).length, 178);
});

test("a signed quote is an Ed25519 check of exactly that message, all inside the instruction", async () => {
  const signer = await generateKeyPairSigner();
  const ix = await signQuote(signer, QUOTE);
  assert.equal(ix.programAddress, ED25519_PROGRAM_ADDRESS);
  const d = ix.data!;
  const u16 = (at: number) => d[at]! | (d[at + 1]! << 8);
  assert.deepEqual([d[0], u16(2), u16(4), u16(6), u16(8), u16(10), u16(12), u16(14)], [1, 48, 0xffff, 16, 0xffff, 112, 178, 0xffff]);
  assert.deepEqual(Array.from(d.slice(16, 48)), Array.from(getAddressEncoder().encode(signer.address)));
  const message = d.slice(112);
  assert.deepEqual(Array.from(message), Array.from(quoteMessage(QUOTE)));
  assert.ok(await verifySignature(signer.keyPair.publicKey, d.slice(48, 112) as never, message));
});
