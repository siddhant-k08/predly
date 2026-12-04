import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { REPO_ROOT } from "./env";
import { releaseCommit } from "./release";

const dir = mkdtempSync(path.join(tmpdir(), "solpred-release-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("git archive stamps RELEASE with the exported commit", () => {
  assert.match(readFileSync(path.join(REPO_ROOT, ".gitattributes"), "utf8"), /^RELEASE export-subst$/m);
  assert.equal(readFileSync(path.join(REPO_ROOT, "RELEASE"), "utf8"), "$Format:%H$\n");
});

test("the release is the stamped commit; a working copy, a missing file or anything else has none", () => {
  const file = path.join(dir, "RELEASE");
  assert.equal(releaseCommit(dir), null);
  writeFileSync(file, "$Format:%H$\n");
  assert.equal(releaseCommit(dir), null);
  writeFileSync(file, "f5e84e0\n");
  assert.equal(releaseCommit(dir), null, "a short hash is not a release");
  writeFileSync(file, "f5e84e03b3200633c31c8a25af8053e4cf7f23c0\n");
  assert.equal(releaseCommit(dir), "f5e84e03b3200633c31c8a25af8053e4cf7f23c0");
});
