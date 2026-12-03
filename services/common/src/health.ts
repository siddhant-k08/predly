import { createServer, type Server } from "node:http";

export type Beat = { started: number; ok: number | null; failed: number | null; error: string | null; failures: number };

type Work = { ok: number | null; failed: number | null; failures: number; error: string | null };

type Gauge = { value: number; limit: number; detail: string | null };

const beats = new Map<string, Beat>();
const work = new Map<string, Work>();
const gauges = new Map<string, Gauge>();

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function beatStart(name: string, now = Date.now()): void {
  const b = beats.get(name);
  beats.set(name, { started: now, ok: b?.ok ?? null, failed: b?.failed ?? null, error: b?.error ?? null, failures: b?.failures ?? 0 });
}

export function beatOk(name: string, now = Date.now()): void {
  const b = beats.get(name);
  if (b) beats.set(name, { ...b, ok: now, error: null, failures: 0 });
}

export function beatFail(name: string, error: unknown, now = Date.now()): void {
  const b = beats.get(name);
  if (b) beats.set(name, { ...b, failed: now, error: message(error), failures: b.failures + 1 });
}

export function workOk(name: string, now = Date.now()): void {
  const w = work.get(name);
  work.set(name, { ok: now, failed: w?.failed ?? null, failures: 0, error: null });
}

export function workFail(name: string, error: unknown, now = Date.now()): void {
  const w = work.get(name);
  work.set(name, { ok: w?.ok ?? null, failed: now, failures: (w?.failures ?? 0) + 1, error: message(error) });
}

export function setGauge(name: string, value: number, limit: number, detail: string | null = null): void {
  gauges.set(name, { value, limit, detail });
}

export function resetBeats(): void {
  beats.clear();
  work.clear();
  gauges.clear();
}

export type HealthLimits = { loopFailures: number; workFailures: number };

export const DEFAULT_HEALTH_LIMITS: HealthLimits = { loopFailures: 5, workFailures: 3 };

export type HealthReport = {
  ok: boolean;
  loops: Record<string, { startedAgoMs: number; okAgoMs: number | null; lastError: string | null }>;
  work: { ok: boolean; problems: string[] };
};

const ago = (now: number, t: number | null) => (t === null ? "never" : `${Math.round((now - t) / 1000)}s ago`);

export function healthReport(staleAfterMs: number, now = Date.now(), limits: HealthLimits = DEFAULT_HEALTH_LIMITS): HealthReport {
  const loops: HealthReport["loops"] = {};
  const problems: string[] = [];
  let ok = beats.size > 0;
  for (const [name, b] of beats) {
    const startedAgoMs = now - b.started;
    if (startedAgoMs > staleAfterMs) ok = false;
    loops[name] = { startedAgoMs, okAgoMs: b.ok === null ? null : now - b.ok, lastError: b.error };
    if (b.failures >= limits.loopFailures) {
      problems.push(`loop ${name} failed ${b.failures} times in a row, last success ${ago(now, b.ok)}: ${b.error}`);
    }
  }
  for (const [name, w] of work) {
    if (w.failures >= limits.workFailures) {
      problems.push(`${name} failed ${w.failures} times in a row, last success ${ago(now, w.ok)}: ${w.error}`);
    }
  }
  for (const [name, g] of gauges) {
    if (g.value > g.limit) problems.push(`${name} is ${g.value}, over the limit of ${g.limit}${g.detail ? ` (${g.detail})` : ""}`);
  }
  return { ok, loops, work: { ok: problems.length === 0, problems } };
}

export function serveHealth(port: number, staleAfterMs: number, host = "127.0.0.1", limits: HealthLimits = DEFAULT_HEALTH_LIMITS): Server {
  const server = createServer((req, res) => {
    if (req.method !== "GET" || (req.url ?? "").split("?")[0] !== "/health") {
      res.writeHead(404).end();
      return;
    }
    const report = healthReport(staleAfterMs, Date.now(), limits);
    res.writeHead(report.ok ? 200 : 503, { "content-type": "application/json" }).end(JSON.stringify(report));
  });
  server.listen(port, host);
  return server;
}

export function startHealthFromEnv(): Server | null {
  const port = Number(process.env.HEALTH_PORT ?? 0);
  if (!port) return null;
  return serveHealth(port, Number(process.env.HEALTH_STALE_SECS ?? 600) * 1000, "127.0.0.1", {
    loopFailures: Number(process.env.HEALTH_LOOP_FAILURES ?? DEFAULT_HEALTH_LIMITS.loopFailures),
    workFailures: Number(process.env.HEALTH_WORK_FAILURES ?? DEFAULT_HEALTH_LIMITS.workFailures),
  });
}
