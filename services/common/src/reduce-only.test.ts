import assert from "node:assert/strict";
import { test } from "node:test";
import { marketTimes, reduceOnlyLeadSecs } from "./reduce-only";

const leads = { reduceOnlyShortSecs: 300, reduceOnlyLongSecs: 86_400 };

test("hourly crypto turns reduce-only 5 min before the close; everything else a day before", () => {
  for (const t of ["KXBTCD-25DEC0217-T95000", "KXETHD-25DEC0217-T3500", "KXSOLD-25DEC0217-T200", "kxbtcd-25dec0217-t95000"]) {
    assert.equal(reduceOnlyLeadSecs(t, leads), 300, t);
  }
  for (const t of ["KXBTCMAXMON-BTC-25DEC31-130000", "KXCPIYOY-26JAN-T2.8", "KXAAAGASM-25DEC31-3.10", "NEWSERIES-1"]) {
    assert.equal(reduceOnlyLeadSecs(t, leads), 86_400, t);
  }
});

test("on-chain close is the source close; reduce-only starts the lead before it", () => {
  assert.deepEqual(marketTimes("KXBTCD-25DEC0217-T95000", 1_800_000_000, leads), {
    closeTs: 1_800_000_000n,
    reduceOnlyTs: 1_799_999_700n,
  });
  assert.deepEqual(marketTimes("KXCPIYOY-26JAN-T2.8", 1_800_000_000, leads), {
    closeTs: 1_800_000_000n,
    reduceOnlyTs: 1_799_913_600n,
  });
});
