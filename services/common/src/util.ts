import { readFileSync } from "node:fs";
import { createKeyPairSignerFromBytes, type KeyPairSigner } from "@solana/kit";
import { beatFail, beatOk, beatStart } from "./health";

export async function loadKeypairSigner(fileOrJson: string): Promise<KeyPairSigner> {
  const inline = fileOrJson.trimStart().startsWith("[");
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(JSON.parse(inline ? fileOrJson : readFileSync(fileOrJson, "utf8")) as number[]);
  } catch (e) {
    const what = inline ? "(inline JSON)" : fileOrJson;
    throw new Error(`Cannot read keypair ${what}: ${inline ? "not a JSON array of bytes" : (e as Error).message}`);
  }
  return createKeyPairSignerFromBytes(bytes);
}

type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function jsonSafe(_k: string, v: unknown) {
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Error) return { message: v.message, stack: v.stack?.split("\n").slice(0, 3).join(" | ") };
  return v;
}

const SECRET_IN_URL = /([?&](?:api[-_]?key|access[-_]?token|token|key|secret)=)[^&\s"\\]+/gi;

export function redactSecrets(text: string): string {
  return text.replace(SECRET_IN_URL, "$1***");
}

export function urlForLogs(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "(invalid URL)";
  }
}

export function createLogger(service: string) {
  const min = ORDER[(process.env.LOG_LEVEL as Level) ?? "info"] ?? 20;
  const write = (level: Level, msg: string, fields?: Record<string, unknown>) => {
    if (ORDER[level] < min) return;
    const line = { t: new Date().toISOString(), level, service, msg, ...fields };
    const out = redactSecrets(JSON.stringify(line, jsonSafe));
    if (level === "error" || level === "warn") console.error(out);
    else console.log(out);
  };
  return {
    debug: (m: string, f?: Record<string, unknown>) => write("debug", m, f),
    info: (m: string, f?: Record<string, unknown>) => write("info", m, f),
    warn: (m: string, f?: Record<string, unknown>) => write("warn", m, f),
    error: (m: string, f?: Record<string, unknown>) => write("error", m, f),
  };
}

export type Logger = ReturnType<typeof createLogger>;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const secs = Number(header);
  if (Number.isFinite(secs) && secs >= 0) return secs * 1000;
  const at = Date.parse(header);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

export const MAX_INLINE_RETRY_WAIT_MS = 3_000;

export class Remembered<T> {
  private readonly hits = new Map<string, T>();
  private readonly misses = new Map<string, number>();

  constructor(
    private readonly missTtlMs = 600_000,
    private readonly now: () => number = Date.now,
  ) {}

  async get(key: string, fetch: () => Promise<T>): Promise<T | undefined> {
    if (this.hits.has(key)) return this.hits.get(key);
    const missedAt = this.misses.get(key);
    if (missedAt !== undefined && this.now() - missedAt < this.missTtlMs) return undefined;
    try {
      const value = await fetch();
      this.hits.set(key, value);
      this.misses.delete(key);
      return value;
    } catch {
      this.misses.set(key, this.now());
      return undefined;
    }
  }
}

export async function fetchJson<T>(
  url: string,
  opts: { retries?: number; timeoutMs?: number; init?: RequestInit } = {},
): Promise<T> {
  const retries = opts.retries ?? 6;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 8_000);
    try {
      const res = await fetch(url, { ...opts.init, signal: ctrl.signal });
      if (res.status === 404) throw Object.assign(new Error(`404 ${url}`), { status: 404, fatal: true });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status} ${url}`), { status: res.status, retryAfterMs: retryAfterMs(res.headers.get("retry-after")) });
      return (await res.json()) as T;
    } catch (e) {
      lastErr = e;
      if ((e as { fatal?: boolean }).fatal) break;
      const status = (e as { status?: number }).status;
      if (status && status >= 400 && status < 500 && status !== 429) break;
      const asked = (e as { retryAfterMs?: number }).retryAfterMs;
      if (asked !== undefined && asked > MAX_INLINE_RETRY_WAIT_MS) break;
      if (attempt < retries) await sleep(Math.max(asked ?? 0, Math.min(200 * 2 ** attempt, 3_000) * (0.5 + Math.random())));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

export function every(ms: number, fn: () => Promise<void>, log?: Logger, name = "task", initialDelayMs = 0): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const tick = async () => {
    if (stopped) return;
    const started = Date.now();
    beatStart(name, started);
    try {
      await fn();
      beatOk(name);
    } catch (e) {
      beatFail(name, e);
      log?.warn(`${name} failed`, { err: e as Error });
    }
    if (!stopped) timer = setTimeout(tick, Math.max(0, ms - (Date.now() - started)));
  };
  if (initialDelayMs > 0) timer = setTimeout(tick, initialDelayMs);
  else void tick();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}

export function nowSecs(): number {
  return Math.floor(Date.now() / 1000);
}
