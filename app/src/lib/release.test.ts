import assert from "node:assert/strict";
import { test } from "node:test";
import { releaseOf } from "../../next.config";

const deployed = "4b1d57474df15a577d175db8f31598a8f81c69d2";

test("a build from a git archive shows the commit stamped into RELEASE", () => {
  assert.equal(releaseOf(`${deployed}\n`), deployed);
  assert.equal(releaseOf(`${deployed}\n`, "0".repeat(40)), deployed);
});

test("a build Vercel runs from a Git push shows the commit it checked out", () => {
  assert.equal(releaseOf("$Format:%H$\n", deployed), deployed);
});

test("a build with no commit to show shows none rather than a wrong one", () => {
  assert.equal(releaseOf("$Format:%H$\n"), "");
  assert.equal(releaseOf("", "main"), "");
});
