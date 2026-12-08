import assert from "node:assert/strict";
import { test } from "node:test";
import { priceLimitError, priceMovedError, quoteExpiredError } from "./cosign";

test("a build beyond the price the trader accepted is refused with the new price; at the limit it goes through", () => {
  const openLimit = 45_089n;
  assert.equal(priceLimitError("open", openLimit, openLimit), null);
  const above = priceLimitError("open", openLimit + 1n, openLimit);
  assert.equal(above?.statusCode, 409);
  assert.equal(above?.message, "The entry price is now 4.509¢, above the 4.5089¢ you accepted. Review the new price and try again.");
  assert.deepEqual(above?.details, { price: "45090", limit: "45089" });

  const closeLimit = 285_884n;
  assert.equal(priceLimitError("close", closeLimit, closeLimit), null);
  const below = priceLimitError("close", closeLimit - 1n, closeLimit);
  assert.equal(below?.message, "The exit price is now 28.5883¢, below the 28.5884¢ you accepted. Review the new price and try again.");
  assert.equal(priceLimitError("close", 290_884n, closeLimit), null, "a better exit than accepted is fine");
});

test("a price that moved while the wallet signed is refused in cents, with what to do next", () => {
  const moved = priceMovedError(130_642n, 144_237n, 130_642n);
  assert.equal(moved.statusCode, 409);
  assert.equal(moved.message, "Price moved from 13.0642¢ to 14.4237¢ while you were signing. Review the new price and try again.");
  assert.deepEqual(moved.details, { quoted: "130642", current: "144237" });
  assert.match(moved.message, /^Price moved/, "the e2e script retries on this prefix");
});

test("an expired quote says how old the price is and what to do next; the live quote lifetime is 20 s", () => {
  const expired = quoteExpiredError(21);
  assert.equal(expired.statusCode, 409);
  assert.equal(expired.message, "Quote expired: the price is 21s old. Try again for a new price.");
  assert.match(expired.message, /^Quote expired/, "the e2e script retries on this prefix");
});
