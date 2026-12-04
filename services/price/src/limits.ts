export type RateLimitConfig = {
  trustProxyHops: number;
  faucetPerIpHour: number;
  faucetPerIpDay: number;
  newWalletsPerHour: number;
  newWalletsPerDay: number;
  txPerIpMinute: number;
  opensPerIpHour: number;
  submitsPerIpMinute: number;
  readsPerIpMinute: number;
  streamsPerIp: number;
  streamsTotal: number;
};

export const DEFAULT_RATE_LIMITS: RateLimitConfig = {
  trustProxyHops: 0,
  faucetPerIpHour: 3,
  faucetPerIpDay: 10,
  newWalletsPerHour: 20,
  newWalletsPerDay: 60,
  txPerIpMinute: 60,
  opensPerIpHour: 60,
  submitsPerIpMinute: 60,
  readsPerIpMinute: 600,
  streamsPerIp: 4,
  streamsTotal: 200,
};

const ENV_NAMES: Record<keyof RateLimitConfig, string> = {
  trustProxyHops: "TRUST_PROXY_HOPS",
  faucetPerIpHour: "FAUCET_PER_IP_HOUR",
  faucetPerIpDay: "FAUCET_PER_IP_DAY",
  newWalletsPerHour: "FAUCET_NEW_WALLETS_PER_HOUR",
  newWalletsPerDay: "FAUCET_NEW_WALLETS_PER_DAY",
  txPerIpMinute: "TX_PER_IP_MINUTE",
  opensPerIpHour: "OPENS_PER_IP_HOUR",
  submitsPerIpMinute: "SUBMITS_PER_IP_MINUTE",
  readsPerIpMinute: "READS_PER_IP_MINUTE",
  streamsPerIp: "STREAMS_PER_IP",
  streamsTotal: "STREAMS_TOTAL",
};

export function rateLimitConfig(env: Record<string, string | undefined> = process.env): RateLimitConfig {
  const cfg = { ...DEFAULT_RATE_LIMITS };
  for (const key of Object.keys(ENV_NAMES) as (keyof RateLimitConfig)[]) {
    const raw = env[ENV_NAMES[key]];
    if (raw === undefined || raw === "") continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) throw new Error(`${ENV_NAMES[key]} must be a whole number, got "${raw}"`);
    cfg[key] = n;
  }
  return cfg;
}

export class SlidingWindow {
  private readonly hits = new Map<string, number[]>();

  constructor(
    readonly limit: number,
    readonly windowMs: number,
  ) {}

  check(key: string, now = Date.now()): number {
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    this.hits.set(key, recent);
    return recent.length >= this.limit ? Math.max(1, Math.ceil((recent[0]! + this.windowMs - now) / 1000)) : 0;
  }

  record(key: string, now = Date.now()): void {
    const recent = this.hits.get(key) ?? [];
    recent.push(now);
    this.hits.set(key, recent);
  }

  take(key: string, now = Date.now()): number {
    const wait = this.check(key, now);
    if (!wait) this.record(key, now);
    return wait;
  }

  prune(now = Date.now()): void {
    for (const [key, times] of this.hits) {
      const recent = times.filter((t) => now - t < this.windowMs);
      if (recent.length === 0) this.hits.delete(key);
      else this.hits.set(key, recent);
    }
  }

  size(): number {
    return this.hits.size;
  }
}

export type Refusal = { retryAfterSecs: number; message: string };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const GLOBAL = "all";

function wait(secs: number): string {
  if (secs < 90) return `${secs}s`;
  if (secs < 5_400) return `${Math.ceil(secs / 60)} min`;
  return `${Math.ceil(secs / 3_600)} h`;
}

export class RateLimits {
  private readonly faucetHour: SlidingWindow;
  private readonly faucetDay: SlidingWindow;
  private readonly walletsHour: SlidingWindow;
  private readonly walletsDay: SlidingWindow;
  private readonly tx: SlidingWindow;
  private readonly opens: SlidingWindow;
  private readonly submits: SlidingWindow;
  private readonly reads: SlidingWindow;
  private readonly streams = new Map<string, number>();
  private streamsOpen = 0;

  constructor(readonly cfg: RateLimitConfig) {
    this.faucetHour = new SlidingWindow(cfg.faucetPerIpHour, HOUR);
    this.faucetDay = new SlidingWindow(cfg.faucetPerIpDay, DAY);
    this.walletsHour = new SlidingWindow(cfg.newWalletsPerHour, HOUR);
    this.walletsDay = new SlidingWindow(cfg.newWalletsPerDay, DAY);
    this.tx = new SlidingWindow(cfg.txPerIpMinute, 60_000);
    this.opens = new SlidingWindow(cfg.opensPerIpHour, HOUR);
    this.submits = new SlidingWindow(cfg.submitsPerIpMinute, 60_000);
    this.reads = new SlidingWindow(cfg.readsPerIpMinute, 60_000);
  }

  private all(key: string, now: number, rules: [SlidingWindow, (secs: number) => string][]): Refusal | null {
    for (const [w, message] of rules) {
      const secs = w.check(key, now);
      if (secs) return { retryAfterSecs: secs, message: message(secs) };
    }
    for (const [w] of rules) w.record(key, now);
    return null;
  }

  faucet(ip: string, now = Date.now()): Refusal | null {
    return this.all(ip, now, [
      [this.faucetDay, (s) => `This network has used its faucet claims for today. Try again in ${wait(s)}.`],
      [this.faucetHour, (s) => `Too many faucet claims from this network. Try again in ${wait(s)}.`],
    ]);
  }

  newWallet(now = Date.now()): Refusal | null {
    return this.all(GLOBAL, now, [
      [this.walletsDay, (s) => `The faucet has funded its daily number of new wallets. Try again in ${wait(s)}, or use a wallet that already holds test USDC.`],
      [this.walletsHour, (s) => `The faucet is funding many new wallets right now. Try again in ${wait(s)}.`],
    ]);
  }

  newLpAccount(now = Date.now()): Refusal | null {
    return this.all(GLOBAL, now, [
      [this.walletsDay, (s) => `The sponsor has paid for its daily number of new accounts. Try again in ${wait(s)}, or deposit from a wallet that has deposited before.`],
      [this.walletsHour, (s) => `Many new accounts are being opened right now. Try again in ${wait(s)}, or deposit from a wallet that has deposited before.`],
    ]);
  }

  transaction(ip: string, kind: string, now = Date.now()): Refusal | null {
    const rules: [SlidingWindow, (secs: number) => string][] = [[this.tx, (s) => `Too many requests from this network. Try again in ${wait(s)}.`]];
    if (kind === "open") rules.push([this.opens, (s) => `Too many new positions from this network. Try again in ${wait(s)}.`]);
    return this.all(ip, now, rules);
  }

  submit(ip: string, now = Date.now()): Refusal | null {
    const minute = this.submits.take(ip, now);
    return minute ? { retryAfterSecs: minute, message: `Too many submissions from this network. Try again in ${wait(minute)}.` } : null;
  }

  read(ip: string, now = Date.now()): Refusal | null {
    const secs = this.reads.take(ip, now);
    return secs ? { retryAfterSecs: secs, message: `Too many requests from this network. Try again in ${wait(secs)}.` } : null;
  }

  openStream(ip: string): Refusal | null {
    if ((this.streams.get(ip) ?? 0) >= this.cfg.streamsPerIp) return { retryAfterSecs: 60, message: `This network already has ${this.cfg.streamsPerIp} open streams. Close one and try again.` };
    if (this.streamsOpen >= this.cfg.streamsTotal) return { retryAfterSecs: 60, message: "The server has as many open streams as it serves. Try again in a minute." };
    this.streams.set(ip, (this.streams.get(ip) ?? 0) + 1);
    this.streamsOpen += 1;
    return null;
  }

  closeStream(ip: string): void {
    const n = this.streams.get(ip) ?? 0;
    if (n <= 0) return;
    if (n === 1) this.streams.delete(ip);
    else this.streams.set(ip, n - 1);
    this.streamsOpen -= 1;
  }

  prune(now = Date.now()): void {
    for (const w of [this.faucetHour, this.faucetDay, this.walletsHour, this.walletsDay, this.tx, this.opens, this.submits, this.reads]) w.prune(now);
  }
}
