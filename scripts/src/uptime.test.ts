import assert from "node:assert/strict";
import { test } from "node:test";
import { uptimeProblems, type UptimeInput } from "./uptime";

const NOW = 1_800_000_000;
function healthy(over: Partial<UptimeInput> = {}): UptimeInput {
  return {
    status: {
      ok: true,
      children: [{ name: "price", running: true, healthy: true, work: [] }, { name: "indexer", running: true, healthy: true, work: [] }],
      wallets: [{ label: "sponsor", address: "S", sol: "0.939", low: false, error: null }],
      alerts: [],
    },
    markets: [
      { status: "Active", resolvedTs: "0" }, { status: "Active", resolvedTs: "0" }, { status: "Active", resolvedTs: "0" },
      { status: "Settled", resolvedTs: String(NOW - 3_600) },
    ],
    pages: [{ url: "https://app", status: 200 }],
    nowSecs: NOW,
    minActiveMarkets: 3,
    maxHoursWithoutResult: 30,
    ...over,
  };
}

test("a healthy stack has no problems", () => {
  assert.deepEqual(uptimeProblems(healthy()), []);
});

test("every kind of trouble is named", () => {
  const status = healthy().status!;
  const p = uptimeProblems(healthy({
    status: {
      ok: false,
      children: [
        { name: "price", running: false, healthy: null },
        { name: "indexer", running: true, healthy: false },
        { name: "relayer", running: true, healthy: true, work: ["settlement overdue"] },
      ],
      wallets: [{ ...status.wallets[0]!, low: true, sol: "0.41" }, { label: "operator", address: "O", sol: null, low: false, error: "rpc down" }],
      alerts: [{ key: "crash:price", text: "price keeps exiting" }],
    },
    markets: [{ status: "Active", resolvedTs: "0" }, { status: "Settled", resolvedTs: String(NOW - 40 * 3_600) }],
    pages: [{ url: "https://app/market", status: 500 }, { url: "https://app", status: null }],
  }));
  assert.deepEqual(p, [
    "backend reports not ok",
    "price is not running",
    "indexer is unhealthy",
    "relayer: settlement overdue",
    "sponsor wallet is low: 0.41 SOL",
    "operator wallet balance unreadable: rpc down",
    "alert: price keeps exiting",
    "only 1 markets open (want 3)",
    "no market resolved with a winner for 40.0 h (want one every 30 h)",
    "https://app/market answered 500",
    "https://app answered nothing",
  ]);
});

test("an unreachable backend is a problem, not a crash", () => {
  assert.deepEqual(uptimeProblems(healthy({ status: null, statusError: "fetch failed", markets: null, marketsError: "HTTP 502" })), [
    "backend status unreachable: fetch failed",
    "markets unreadable: HTTP 502",
  ]);
  assert.deepEqual(uptimeProblems(healthy({ markets: [{ status: "Active", resolvedTs: "0" }, { status: "Active", resolvedTs: "0" }, { status: "Active", resolvedTs: "0" }] })), ["no market has resolved with a winner yet"]);
});

test("a voided market is not a result: two real devnet markets, a void 26 h ago and the last winner 31 h ago", () => {
  const voided = { status: "Voided", resolvedTs: "1796313600", winningOutcome: 255 };
  const won = { status: "Settled", resolvedTs: "1796295770", winningOutcome: 1 };
  const nowSecs = Number(won.resolvedTs) + 31 * 3_600;
  const active = [{ status: "Active", resolvedTs: "0" }, { status: "Active", resolvedTs: "0" }, { status: "Active", resolvedTs: "0" }];
  assert.deepEqual(uptimeProblems(healthy({ nowSecs, markets: [...active, voided, won] })), ["no market resolved with a winner for 31.0 h (want one every 30 h)"]);
  assert.deepEqual(uptimeProblems(healthy({ nowSecs: nowSecs - 2 * 3_600, markets: [...active, voided, won] })), []);
});
