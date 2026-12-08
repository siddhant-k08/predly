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

export function waitText(secs: number): string {
  if (secs < 90) return `${secs}s`;
  if (secs < 5_400) return `${Math.ceil(secs / 60)} min`;
  return `${Math.ceil(secs / 3_600)} h`;
}
