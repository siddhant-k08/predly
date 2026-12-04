import assert from "node:assert/strict";
import { test } from "node:test";
import { createKeyPairSignerFromBytes, createKeyPairSignerFromPrivateKeyBytes, getBase58Encoder } from "@solana/kit";
import { burnerSecretKey } from "./burner-key";

test("the copied burner key is the standard 64-byte secret key in base58, which wallets import as the same address", async () => {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const burner = await createKeyPairSignerFromPrivateKeyBytes(seed);
  const secret = await burnerSecretKey(seed);
  const bytes = new Uint8Array(getBase58Encoder().encode(secret));
  assert.equal(bytes.length, 64);
  assert.deepEqual(bytes.slice(0, 32), seed);
  assert.equal((await createKeyPairSignerFromBytes(bytes)).address, burner.address);
});
