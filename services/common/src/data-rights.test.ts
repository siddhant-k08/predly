import assert from "node:assert/strict";
import { test } from "node:test";
import { SOURCE_KALSHI, SOURCE_MANUAL, SOURCE_POLYMARKET } from "@solpred/sdk";
import { DATA_RIGHTS_REASON, dataRightsFrom, dataRightsJson, sourcePaused } from "./data-rights";

test("Kalshi stays paused unless an explicit setting lifts it", () => {
  const r = dataRightsFrom({});
  assert.equal(sourcePaused(r, SOURCE_KALSHI), true);
  assert.equal(sourcePaused(r, SOURCE_POLYMARKET), false);
  assert.equal(r.reason, DATA_RIGHTS_REASON);
  assert.deepEqual(dataRightsJson(r), { paused: true, sources: ["Kalshi"], reason: DATA_RIGHTS_REASON });
});

test("only an explicit none lifts the pause; an empty value keeps it", () => {
  const lifted = dataRightsFrom({ DATA_RIGHTS_PAUSED: " None " });
  assert.equal(sourcePaused(lifted, SOURCE_KALSHI), false);
  assert.deepEqual(dataRightsJson(lifted), { paused: false, sources: [], reason: null });
  assert.equal(sourcePaused(dataRightsFrom({ DATA_RIGHTS_PAUSED: "" }), SOURCE_KALSHI), true);
  assert.equal(sourcePaused(dataRightsFrom({ DATA_RIGHTS_PAUSED: "  " }), SOURCE_KALSHI), true);
});

test("sources are matched by name, case-insensitively, and unknown names are refused", () => {
  const r = dataRightsFrom({ DATA_RIGHTS_PAUSED: "kalshi, Test fixture, KALSHI", DATA_RIGHTS_REASON: "  custom  " });
  assert.deepEqual(r.sources, ["Kalshi", "Test fixture"]);
  assert.equal(sourcePaused(r, SOURCE_MANUAL), true);
  assert.equal(r.reason, "custom");
  assert.throws(() => dataRightsFrom({ DATA_RIGHTS_PAUSED: "kalsh" }), /unknown source "kalsh"/);
  assert.equal(sourcePaused(undefined, SOURCE_KALSHI), false);
});
