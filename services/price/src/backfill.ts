export const DEFAULT_BACKOFF_MS = 60_000;

export class BackfillQueue {
  private readonly pending = new Set<string>();
  private notBefore = 0;
  private running = false;

  constructor(
    private readonly concurrency = 2,
    private readonly now: () => number = Date.now,
  ) {}

  add(market: string): void {
    this.pending.add(market);
  }

  keepOnly(markets: ReadonlySet<string>): void {
    for (const m of [...this.pending]) if (!markets.has(m)) this.pending.delete(m);
  }

  waiting(): string[] {
    return [...this.pending];
  }

  pausedFor(): number {
    return Math.max(0, this.notBefore - this.now());
  }

  async run(work: (market: string) => Promise<void>, onError?: (market: string, e: unknown) => void): Promise<void> {
    if (this.running || this.pending.size === 0 || this.now() < this.notBefore) return;
    this.running = true;
    try {
      const todo = [...this.pending];
      let next = 0;
      const worker = async () => {
        while (next < todo.length && this.now() >= this.notBefore) {
          const market = todo[next++]!;
          try {
            await work(market);
            this.pending.delete(market);
          } catch (e) {
            onError?.(market, e);
            if ((e as { status?: number }).status === 429) {
              this.notBefore = this.now() + ((e as { retryAfterMs?: number }).retryAfterMs ?? DEFAULT_BACKOFF_MS);
            }
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(this.concurrency, todo.length) }, worker));
    } finally {
      this.running = false;
    }
  }
}
