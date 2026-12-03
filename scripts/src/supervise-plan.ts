export type ChildSpec = {
  name: string;
  command: string[];
  env?: Record<string, string>;
  health?: string;
};

export function nextQuickExits(previous: number, ranMs: number, stableMs: number): number {
  return ranMs >= stableMs ? 0 : previous + 1;
}

export function restartDelayMs(quickExits: number, baseMs: number, maxMs: number): number {
  return Math.min(maxMs, baseMs * 2 ** Math.min(30, Math.max(0, quickExits)));
}

export type Route = "indexer" | "status" | "price";

export function routeFor(url: string): Route {
  const path = url.split("?")[0] ?? "/";
  if (path === "/status") return "status";
  if (path === "/api" || path.startsWith("/api/")) return "indexer";
  return "price";
}

export function healthAction(
  failures: number,
  ok: boolean,
  runningMs: number,
  graceMs: number,
  threshold: number,
): { failures: number; restart: boolean } {
  if (ok) return { failures: 0, restart: false };
  if (runningMs < graceMs) return { failures, restart: false };
  return { failures: failures + 1, restart: failures + 1 >= threshold };
}

export function workProblems(body: unknown): string[] {
  const work = (body as { work?: { ok?: unknown; problems?: unknown } } | null)?.work;
  if (!work || work.ok !== false || !Array.isArray(work.problems)) return [];
  return work.problems.filter((p): p is string => typeof p === "string");
}

export class AlertGate {
  private readonly lastSent = new Map<string, number>();

  constructor(private readonly repeatMs: number) {}

  raise(key: string, now: number): boolean {
    const last = this.lastSent.get(key);
    if (last !== undefined && now - last < this.repeatMs) return false;
    this.lastSent.set(key, now);
    return true;
  }

  clear(key: string): boolean {
    return this.lastSent.delete(key);
  }

  active(): string[] {
    return [...this.lastSent.keys()].sort();
  }
}

export function parseWallets(spec: string): { label: string; address: string }[] {
  return spec
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [label, address] = s.split("=").map((x) => x.trim());
      if (!label || !address) throw new Error(`WATCH_WALLETS entry "${s}" is not label=address`);
      return { label, address };
    });
}

export function webhookBody(url: string, text: string): Record<string, string> {
  return /^https:\/\/(\w+\.)?discord(app)?\.com\//.test(url) ? { content: text } : { text };
}

export function forwardedFor(existing: string | string[] | undefined, remote: string | undefined): string {
  const prior = Array.isArray(existing) ? existing.join(", ") : existing;
  return [prior, remote].filter((x): x is string => Boolean(x)).join(", ");
}
