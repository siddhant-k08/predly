import { createServer, type Server } from "node:http";

export type Beat = { started: number; ok: number | null; failed: number | null; error: string | null };

const beats = new Map<string, Beat>();

export function beatStart(name: string, now = Date.now()): void {
  const b = beats.get(name);
  beats.set(name, { started: now, ok: b?.ok ?? null, failed: b?.failed ?? null, error: b?.error ?? null });
}

export function beatOk(name: string, now = Date.now()): void {
  const b = beats.get(name);
  if (b) beats.set(name, { ...b, ok: now, error: null });
}

export function beatFail(name: string, error: unknown, now = Date.now()): void {
  const b = beats.get(name);
  if (b) beats.set(name, { ...b, failed: now, error: error instanceof Error ? error.message : String(error) });
}

export function resetBeats(): void {
  beats.clear();
}

export type HealthReport = {
  ok: boolean;
  loops: Record<string, { startedAgoMs: number; okAgoMs: number | null; lastError: string | null }>;
};

export function healthReport(staleAfterMs: number, now = Date.now()): HealthReport {
  const loops: HealthReport["loops"] = {};
  let ok = beats.size > 0;
  for (const [name, b] of beats) {
    const startedAgoMs = now - b.started;
    if (startedAgoMs > staleAfterMs) ok = false;
    loops[name] = { startedAgoMs, okAgoMs: b.ok === null ? null : now - b.ok, lastError: b.error };
  }
  return { ok, loops };
}

export function serveHealth(port: number, staleAfterMs: number, host = "127.0.0.1"): Server {
  const server = createServer((req, res) => {
    if (req.method !== "GET" || (req.url ?? "").split("?")[0] !== "/health") {
      res.writeHead(404).end();
      return;
    }
    const report = healthReport(staleAfterMs);
    res.writeHead(report.ok ? 200 : 503, { "content-type": "application/json" }).end(JSON.stringify(report));
  });
  server.listen(port, host);
  return server;
}

export function startHealthFromEnv(): Server | null {
  const port = Number(process.env.HEALTH_PORT ?? 0);
  if (!port) return null;
  return serveHealth(port, Number(process.env.HEALTH_STALE_SECS ?? 600) * 1000);
}
