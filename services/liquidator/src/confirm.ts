export class LiquidationConfirmer {
  private readonly streaks = new Map<string, { priceTs: number; count: number }>();

  constructor(readonly ticks: number) {
    if (!Number.isInteger(ticks) || ticks < 1) throw new Error(`LIQUIDATION_CONFIRM_TICKS must be >= 1, got ${ticks}`);
  }

  observe(position: string, priceTs: number, liquidatable: boolean): boolean {
    if (!liquidatable) {
      this.streaks.delete(position);
      return false;
    }
    const streak = this.streaks.get(position);
    if (!streak) {
      this.streaks.set(position, { priceTs, count: 1 });
    } else if (priceTs > streak.priceTs) {
      streak.priceTs = priceTs;
      streak.count++;
    }
    return this.streaks.get(position)!.count >= this.ticks;
  }

  count(position: string): number {
    return this.streaks.get(position)?.count ?? 0;
  }

  retain(open: ReadonlySet<string>): void {
    for (const p of this.streaks.keys()) if (!open.has(p)) this.streaks.delete(p);
  }

  clear(): void {
    this.streaks.clear();
  }
}
