import assert from "node:assert/strict";
import { test } from "node:test";
import { priceLimitError } from "./cosign";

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
