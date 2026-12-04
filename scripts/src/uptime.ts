export type ChildStatus = { name: string; running: boolean; healthy: boolean | null; work?: string[] };
export type WalletStatus = { label: string; address: string; sol: string | null; low: boolean; error: string | null };
export type SupervisorStatus = { ok: boolean; children: ChildStatus[]; wallets: WalletStatus[]; alerts: { text?: string; key?: string }[] };
export type MarketSummary = { status: string; resolvedTs: string; winningOutcome?: number };

const decided = (m: MarketSummary) =>
  Number(m.resolvedTs) > 0 && m.status !== "Voided" && (m.winningOutcome === undefined || m.winningOutcome === 0 || m.winningOutcome === 1);

export type UptimeInput = {
  status: SupervisorStatus | null;
  statusError?: string;
  markets: MarketSummary[] | null;
  marketsError?: string;
  pages: { url: string; status: number | null }[];
  nowSecs: number;
  minActiveMarkets: number;
  maxHoursWithoutResult: number;
  tradingPaused?: boolean;
};

export function uptimeProblems(i: UptimeInput): string[] {
  const out: string[] = [];
  if (!i.status) out.push(`backend status unreachable${i.statusError ? `: ${i.statusError}` : ""}`);
  else {
    if (!i.status.ok) out.push("backend reports not ok");
    for (const c of i.status.children) {
      if (!c.running) out.push(`${c.name} is not running`);
      else if (c.healthy === false) out.push(`${c.name} is unhealthy`);
      for (const w of c.work ?? []) out.push(`${c.name}: ${w}`);
    }
    for (const w of i.status.wallets) {
      if (w.error) out.push(`${w.label} wallet balance unreadable: ${w.error}`);
      else if (w.low) out.push(`${w.label} wallet is low: ${w.sol} SOL`);
    }
    for (const a of i.status.alerts) out.push(`alert: ${a.text ?? a.key ?? "unnamed"}`);
  }
  if (!i.markets) out.push(`markets unreadable${i.marketsError ? `: ${i.marketsError}` : ""}`);
  else if (!i.tradingPaused) {
    const active = i.markets.filter((m) => m.status === "Active").length;
    if (active < i.minActiveMarkets) out.push(`only ${active} markets open (want ${i.minActiveMarkets})`);
    const resolved = i.markets.filter(decided).map((m) => Number(m.resolvedTs));
    const latest = resolved.length ? Math.max(...resolved) : 0;
    const hours = latest ? (i.nowSecs - latest) / 3_600 : Infinity;
    if (hours > i.maxHoursWithoutResult)
      out.push(latest ? `no market resolved with a winner for ${hours.toFixed(1)} h (want one every ${i.maxHoursWithoutResult} h)` : "no market has resolved with a winner yet");
  }
  for (const p of i.pages) if (p.status !== 200) out.push(`${p.url} answered ${p.status ?? "nothing"}`);
  return out;
}

async function getJson<T>(url: string): Promise<{ value: T | null; error?: string }> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return { value: null, error: `HTTP ${res.status}` };
    return { value: (await res.json()) as T };
  } catch (e) {
    return { value: null, error: (e as Error).message };
  }
}

async function pageStatus(url: string): Promise<number | null> {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(20_000) })).status;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const backend = process.env.BACKEND_URL ?? "https://34-202-188-183.sslip.io";
  const app = process.env.APP_URL ?? "https://solana-predictions-perps.vercel.app";
  const status = await getJson<SupervisorStatus>(`${backend}/status`);
  const markets = await getJson<MarketSummary[]>(`${backend}/markets`);
  const config = await getJson<{ dataRights?: { paused: boolean; sources: string[] } }>(`${backend}/config`);

  const pages = await Promise.all([app, `${app}/market`].map(async (url) => ({ url, status: await pageStatus(url) })));
  const problems = uptimeProblems({
    status: status.value,
    statusError: status.error,
    markets: markets.value,
    marketsError: markets.error,
    pages,
    nowSecs: Date.now() / 1000,
    minActiveMarkets: Number(process.env.MIN_ACTIVE_MARKETS ?? 3),
    maxHoursWithoutResult: Number(process.env.MAX_HOURS_WITHOUT_RESULT ?? 30),
    tradingPaused: config.value?.dataRights?.paused === true,
  });
  const wallets = (status.value?.wallets ?? []).map((w) => `${w.label} ${w.sol ?? "?"} SOL`).join(", ");
  const active = markets.value?.filter((m) => m.status === "Active").length ?? "?";
  console.log(`backend ${backend}: ${status.value?.children.length ?? 0} services; ${active} markets open; ${wallets}`);
  const rights = config.value?.dataRights;
  if (rights?.paused) console.log(`trading paused while source data rights are confirmed: ${rights.sources.join(", ")}; open-market and recent-result checks are skipped`);
  if (problems.length) {
    for (const p of problems) console.log(`PROBLEM: ${p}`);
    process.exitCode = 1;
  } else console.log("all checks passed");
}

if (process.argv[1]?.endsWith("uptime.ts")) await main();
