import { spawn, type ChildProcess } from "node:child_process";
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { dataRightsFrom, getEnv, loadKeypairSigner, releaseCommit, REPO_ROOT, sourcePaused, type DataRights } from "@solpred/common";
import { createRpc, SOURCE_KALSHI } from "@solpred/sdk";
import {
  AlertGate,
  forwardedFor,
  healthAction,
  workProblems,
  nextQuickExits,
  parseWallets,
  restartDelayMs,
  routeFor,
  webhookBody,
  type ChildSpec,
} from "./supervise-plan";

export const RPC_SHARES: Record<string, number> = { price: 0.3, indexer: 0.35, liquidator: 0.15, relayer: 0.1, "market-sync": 0.05, supervisor: 0.05 };

export function rpcBudget(name: string, totalRps: number): string {
  return String(Math.round(totalRps * (RPC_SHARES[name] ?? 0) * 100) / 100);
}

export function defaultChildren(rights: DataRights, totalRps = 10): ChildSpec[] {
  const kalshi = !sourcePaused(rights, SOURCE_KALSHI);
  const rpc = (name: string) => ({ RPC_MAX_RPS: rpcBudget(name, totalRps) });
  return [
    { name: "price", command: ["pnpm", "--filter", "@solpred/price", "start"], env: { ...rpc("price"), ...(kalshi ? { INTERNAL_PORT: "8789" } : {}) }, health: "http://127.0.0.1:8787/health" },
    { name: "indexer", command: ["pnpm", "--filter", "@solpred/indexer", "start"], env: rpc("indexer"), health: "http://127.0.0.1:8788/health" },
    {
      name: "liquidator",
      command: ["pnpm", "--filter", "@solpred/liquidator", "start"],
      env: { HEALTH_PORT: "8791", HEALTH_STALE_SECS: "120", ...rpc("liquidator") },
      health: "http://127.0.0.1:8791/health",
    },
    {
      name: "relayer",
      command: ["pnpm", "--filter", "@solpred/relayer", "start"],
      env: { HEALTH_PORT: "8792", HEALTH_STALE_SECS: "180", ...rpc("relayer") },
      health: "http://127.0.0.1:8792/health",
    },
    {
      name: "market-sync",
      command: ["pnpm", "--filter", "@solpred/scripts", "list-markets", "auto", "--watch", "300"],
      env: { HEALTH_PORT: "8793", HEALTH_STALE_SECS: "900", ...rpc("market-sync") },
      health: "http://127.0.0.1:8793/health",
    },
    ...(kalshi
      ? [{ name: "tradability", command: ["pnpm", "--filter", "@solpred/scripts", "tradability", "record", "--url", "http://127.0.0.1:8789", "--every", "30", "--out", "../data/tradability-devnet.jsonl"] }]
      : []),
  ];
}

export type Wallet = { label: string; address: string };

export type SupervisorOptions = {
  children: ChildSpec[];
  cwd: string;
  upstream: { price: number; indexer: number };
  healthIntervalMs: number;
  healthGraceMs: number;
  healthFailures: number;
  stableMs: number;
  restartBaseMs: number;
  restartMaxMs: number;
  crashAlertAfter: number;
  wallets: Wallet[];
  lowBalanceLamports: bigint;
  balanceIntervalMs: number;
  getBalance: (address: string) => Promise<bigint>;
  webhookUrl: string | null;
  alertRepeatMs: number;
  log: (line: string) => void;
  release: string | null;
};

type ChildState = {
  spec: ChildSpec;
  proc: ChildProcess | null;
  startedAt: number;
  restarts: number;
  quickExits: number;
  failures: number;
  healthy: boolean | null;
  work: string[];
  lastExit: { code: number | null; signal: string | null; at: number } | null;
  restartTimer: NodeJS.Timeout | null;
};

export class Supervisor {
  private readonly children: ChildState[];
  private readonly alerts: AlertGate;
  private readonly balances = new Map<string, { lamports: bigint | null; error: string | null; at: number }>();
  private readonly timers: NodeJS.Timeout[] = [];
  private stopping = false;
  readonly sentAlerts: string[] = [];

  constructor(private readonly o: SupervisorOptions) {
    this.children = o.children.map((spec) => ({
      spec,
      proc: null,
      startedAt: 0,
      restarts: 0,
      quickExits: 0,
      failures: 0,
      healthy: null,
      work: [],
      lastExit: null,
      restartTimer: null,
    }));
    this.alerts = new AlertGate(o.alertRepeatMs);
  }

  start(): void {
    for (const c of this.children) this.launch(c);
    this.timers.push(setInterval(() => void this.checkHealth(), this.o.healthIntervalMs));
    if (this.o.wallets.length > 0) {
      void this.checkWallets();
      this.timers.push(setInterval(() => void this.checkWallets(), this.o.balanceIntervalMs));
    }
  }

  private launch(c: ChildState): void {
    if (this.stopping) return;
    const [cmd, ...args] = c.spec.command;
    if (!cmd) throw new Error(`${c.spec.name}: empty command`);
    const proc = spawn(cmd, args, {
      cwd: this.o.cwd,
      env: { ...process.env, ...c.spec.env },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    c.proc = proc;
    c.startedAt = Date.now();
    c.failures = 0;
    c.healthy = null;
    const prefix = (chunk: Buffer) =>
      chunk
        .toString()
        .split("\n")
        .filter(Boolean)
        .forEach((line) => this.o.log(`[${c.spec.name}] ${line}`));
    proc.stdout?.on("data", prefix);
    proc.stderr?.on("data", prefix);
    proc.on("exit", (code, signal) => this.onExit(c, proc, code, signal));
    proc.on("error", (e) => this.o.log(`[supervisor] ${c.spec.name} failed to start: ${e.message}`));
    this.o.log(`[supervisor] started ${c.spec.name} (pid ${proc.pid})`);
  }

  private onExit(c: ChildState, proc: ChildProcess, code: number | null, signal: string | null): void {
    if (c.proc !== proc) return;
    c.proc = null;
    c.healthy = false;
    const ranMs = Date.now() - c.startedAt;
    c.lastExit = { code, signal, at: Date.now() };
    if (this.stopping) return;
    c.quickExits = nextQuickExits(c.quickExits, ranMs, this.o.stableMs);
    const delay = restartDelayMs(c.quickExits, this.o.restartBaseMs, this.o.restartMaxMs);
    this.o.log(`[supervisor] ${c.spec.name} exited (code ${code}, signal ${signal}) after ${Math.round(ranMs / 1000)}s; restarting in ${delay}ms`);
    if (c.quickExits >= this.o.crashAlertAfter) {
      void this.alert(`crash:${c.spec.name}`, `${c.spec.name} keeps exiting (${c.quickExits} quick exits in a row; last code ${code}, signal ${signal})`);
    }
    c.restartTimer = setTimeout(() => {
      c.restartTimer = null;
      c.restarts += 1;
      this.launch(c);
    }, delay);
  }

  private kill(c: ChildState, why: string): void {
    const proc = c.proc;
    if (!proc?.pid) return;
    this.o.log(`[supervisor] stopping ${c.spec.name}: ${why}`);
    const group = -proc.pid;
    try {
      process.kill(group, "SIGTERM");
    } catch {
      return;
    }
    setTimeout(() => {
      if (c.proc === proc) {
        try {
          process.kill(group, "SIGKILL");
        } catch {
        }
      }
    }, 10_000).unref();
  }

  async checkHealth(): Promise<void> {
    await Promise.all(
      this.children.map(async (c) => {
        if (!c.proc) return;
        let ok = true;
        let work: string[] | null = null;
        if (c.spec.health) {
          try {
            const res = await fetch(c.spec.health, { signal: AbortSignal.timeout(5_000) });
            ok = res.ok;
            work = workProblems(await res.json().catch(() => null));
          } catch {
            ok = false;
          }
        }
        if (!c.proc) return;
        if (work !== null) await this.checkWork(c, work);
        const runningMs = Date.now() - c.startedAt;
        const verdict = healthAction(c.failures, ok, runningMs, this.o.healthGraceMs, this.o.healthFailures);
        c.failures = verdict.failures;
        if (ok) {
          c.healthy = true;
          if (runningMs >= this.o.stableMs && this.alerts.clear(`crash:${c.spec.name}`)) {
            await this.notify(`RECOVERED ${c.spec.name} is running again`);
          }
          if (this.alerts.clear(`unhealthy:${c.spec.name}`)) await this.notify(`RECOVERED ${c.spec.name} answers its health check again`);
        } else if (runningMs >= this.o.healthGraceMs) {
          c.healthy = false;
        }
        if (verdict.restart) {
          await this.alert(`unhealthy:${c.spec.name}`, `${c.spec.name} failed ${verdict.failures} health checks in a row; restarting it`);
          c.failures = 0;
          this.kill(c, "health check failing");
        }
      }),
    );
  }

  private async checkWork(c: ChildState, problems: string[]): Promise<void> {
    c.work = problems;
    const key = `work:${c.spec.name}`;
    if (problems.length > 0) {
      await this.alert(key, `${c.spec.name} is failing at its work: ${problems.join("; ")}`);
    } else if (this.alerts.clear(key)) {
      await this.notify(`RECOVERED ${c.spec.name} is doing its work again`);
    }
  }

  async checkWallets(): Promise<void> {
    for (const w of this.o.wallets) {
      try {
        const lamports = await this.o.getBalance(w.address);
        this.balances.set(w.label, { lamports, error: null, at: Date.now() });
        const key = `low:${w.label}`;
        if (lamports < this.o.lowBalanceLamports) {
          await this.alert(key, `${w.label} wallet ${w.address} holds ${sol(lamports)} SOL, below ${sol(this.o.lowBalanceLamports)} SOL`);
        } else if (this.alerts.clear(key)) {
          await this.notify(`RECOVERED ${w.label} wallet holds ${sol(lamports)} SOL again`);
        }
      } catch (e) {
        const prev = this.balances.get(w.label);
        this.balances.set(w.label, { lamports: prev?.lamports ?? null, error: (e as Error).message, at: Date.now() });
      }
    }
  }

  private async alert(key: string, text: string): Promise<void> {
    if (!this.alerts.raise(key, Date.now())) return;
    await this.notify(`ALERT ${text}`);
  }

  private async notify(text: string): Promise<void> {
    this.sentAlerts.push(text);
    this.o.log(`[supervisor] ${text}`);
    const url = this.o.webhookUrl;
    if (!url) return;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(webhookBody(url, `solpred: ${text}`)),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) this.o.log(`[supervisor] alert webhook answered ${res.status}`);
    } catch (e) {
      this.o.log(`[supervisor] alert webhook failed: ${(e as Error).message}`);
    }
  }

  status(): { ok: boolean; release: string | null; children: unknown[]; wallets: unknown[]; alerts: string[]; time: number } {
    const children = this.children.map((c) => ({
      name: c.spec.name,
      running: c.proc !== null,
      pid: c.proc?.pid ?? null,
      healthy: c.healthy,
      work: c.work,
      upSecs: c.proc ? Math.round((Date.now() - c.startedAt) / 1000) : 0,
      restarts: c.restarts,
      lastExit: c.lastExit,
    }));
    const wallets = this.o.wallets.map((w) => {
      const b = this.balances.get(w.label);
      return {
        ...w,
        sol: b?.lamports === null || b?.lamports === undefined ? null : sol(b.lamports),
        low: b?.lamports != null && b.lamports < this.o.lowBalanceLamports,
        error: b?.error ?? null,
      };
    });
    const ok = this.children.every((c) => c.proc !== null && c.healthy !== false && c.work.length === 0);
    return { ok, release: this.o.release, children, wallets, alerts: this.alerts.active(), time: Math.floor(Date.now() / 1000) };
  }

  serve(port: number, host = "0.0.0.0"): Server {
    const server = createServer((req, res) => this.handle(req, res));
    server.listen(port, host);
    return server;
  }

  private handle(req: IncomingMessage, res: ServerResponse): void {
    const route = routeFor(req.url ?? "/");
    if (route === "status") {
      const s = this.status();
      res.writeHead(s.ok ? 200 : 503, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify(s));
      return;
    }
    const upstream = request(
      {
        host: "127.0.0.1",
        port: this.o.upstream[route],
        method: req.method,
        path: req.url,
        headers: { ...req.headers, "x-forwarded-for": forwardedFor(req.headers["x-forwarded-for"], req.socket.remoteAddress) },
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: `${route} unavailable` }));
    });
    res.on("close", () => upstream.destroy());
    req.pipe(upstream);
  }

  async stop(): Promise<void> {
    this.stopping = true;
    for (const t of this.timers) clearInterval(t);
    for (const c of this.children) {
      if (c.restartTimer) clearTimeout(c.restartTimer);
      this.kill(c, "shutting down");
    }
    const deadline = Date.now() + 12_000;
    while (this.children.some((c) => c.proc) && Date.now() < deadline) await new Promise((r) => setTimeout(r, 100));
  }
}

function sol(lamports: bigint): string {
  return (Number(lamports) / 1e9).toFixed(3);
}

async function main() {
  const env = getEnv();
  const num = (name: string, dflt: number) => Number(process.env[name] ?? dflt);
  const rpc = createRpc(env.rpcUrl, {}, { maxPerSecond: Number(rpcBudget("supervisor", num("RPC_MAX_RPS_TOTAL", 10))) });
  let wallets: Wallet[];
  if (process.env.WATCH_WALLETS) {
    wallets = parseWallets(process.env.WATCH_WALLETS);
  } else {
    const operator = await loadKeypairSigner(env.operatorKeypair);
    const sponsor = await loadKeypairSigner(env.sponsorKeypair);
    wallets = [{ label: "operator", address: operator.address }];
    if (sponsor.address !== operator.address) wallets.push({ label: "sponsor", address: sponsor.address });
  }
  const sup = new Supervisor({
    children: process.env.CHILDREN ? (JSON.parse(process.env.CHILDREN) as ChildSpec[]) : defaultChildren(dataRightsFrom(), num("RPC_MAX_RPS_TOTAL", 10)),
    cwd: REPO_ROOT,
    upstream: { price: num("PRICE_PORT", 8787), indexer: num("INDEXER_PORT", 8788) },
    healthIntervalMs: num("HEALTH_INTERVAL_SECS", 15) * 1000,
    healthGraceMs: num("HEALTH_GRACE_SECS", 90) * 1000,
    healthFailures: num("HEALTH_FAILURES", 4),
    stableMs: 60_000,
    restartBaseMs: 1_000,
    restartMaxMs: 30_000,
    crashAlertAfter: 3,
    wallets,
    lowBalanceLamports: BigInt(Math.round(num("LOW_BALANCE_SOL", 1) * 1e9)),
    balanceIntervalMs: num("BALANCE_INTERVAL_SECS", 300) * 1000,
    getBalance: async (address) => (await rpc.getBalance(address as never, { commitment: "confirmed" }).send()).value,
    webhookUrl: process.env.ALERT_WEBHOOK_URL || null,
    alertRepeatMs: num("ALERT_REPEAT_HOURS", 6) * 3_600_000,
    log: (line) => console.log(line),
    release: releaseCommit(),
  });
  const port = num("PORT", 8080);
  sup.serve(port);
  sup.start();
  console.log(`[supervisor] serving on :${port}; watching ${wallets.map((w) => `${w.label} ${w.address}`).join(", ")}`);
  const shutdown = () => void sup.stop().then(() => process.exit(0));
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
