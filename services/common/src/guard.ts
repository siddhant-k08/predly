export type GuardConfig = {
  samples: number;
  maxMove: bigint;
  resetAfterSecs: number;
};

export function median(values: readonly bigint[]): bigint {
  if (values.length === 0) throw new Error("median of nothing");
  const s = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s.at(mid)! : (s.at(mid - 1)! + s.at(mid)!) / 2n;
}

export class MarkGuard {
  private window: bigint[] = [];
  private guarded: bigint | null = null;
  private lastAtMs: number | null = null;

  constructor(private readonly cfg: GuardConfig) {
    if (!Number.isInteger(cfg.samples) || cfg.samples < 1) throw new Error(`MARK_SMOOTHING_SAMPLES must be >= 1, got ${cfg.samples}`);
    if (cfg.maxMove <= 0n) throw new Error("MAX_MARK_MOVE must be positive");
  }

  update(raw: bigint | null, atMs: number): bigint | null {
    if (raw === null || (this.lastAtMs !== null && atMs - this.lastAtMs > this.cfg.resetAfterSecs * 1000)) {
      this.window = [];
      this.guarded = null;
    }
    if (raw === null) {
      this.lastAtMs = null;
      return null;
    }
    this.lastAtMs = atMs;
    this.window.push(raw);
    if (this.window.length > this.cfg.samples) this.window.shift();
    const target = median(this.window);
    if (this.guarded === null) {
      this.guarded = target;
    } else {
      const step = target - this.guarded;
      const cap = this.cfg.maxMove;
      this.guarded += step > cap ? cap : step < -cap ? -cap : step;
    }
    return this.guarded;
  }
}

export function executionPrice(kind: "open" | "close", m: { mark: bigint | null; rawMark: bigint | null }): bigint | null {
  if (m.mark === null || m.rawMark === null) return null;
  if (kind === "open") return m.mark > m.rawMark ? m.mark : m.rawMark;
  return m.mark < m.rawMark ? m.mark : m.rawMark;
}
