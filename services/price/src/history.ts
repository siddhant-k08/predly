import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type PricePoint = { t: number; yes: number | null; no: number | null };

export class PriceHistory {
  private series = new Map<string, PricePoint[]>();

  constructor(
    private readonly dir: string,
    private readonly everyMs = 15_000,
    private readonly maxPoints = 8_000,
  ) {
    mkdirSync(dir, { recursive: true });
  }

  private file(market: string) {
    return path.join(this.dir, `${market}.jsonl`);
  }

  private load(market: string): PricePoint[] {
    let pts = this.series.get(market);
    if (pts) return pts;
    pts = [];
    const f = this.file(market);
    if (existsSync(f)) {
      const lines = readFileSync(f, "utf8").trim().split("\n");
      for (const line of lines.slice(-this.maxPoints)) {
        try {
          pts.push(JSON.parse(line) as PricePoint);
        } catch {
        }
      }
    }
    this.series.set(market, pts);
    return pts;
  }

  record(market: string, t: number, yes: bigint | null, no: bigint | null): void {
    const pts = this.load(market);
    const last = pts[pts.length - 1];
    if (last && t - last.t < this.everyMs) return;
    const p: PricePoint = {
      t,
      yes: yes === null ? null : Number(yes) / 1e6,
      no: no === null ? null : Number(no) / 1e6,
    };
    pts.push(p);
    if (pts.length > this.maxPoints) pts.splice(0, pts.length - this.maxPoints);
    appendFileSync(this.file(market), `${JSON.stringify(p)}\n`);
  }

  backfill(market: string, points: PricePoint[]): number {
    const pts = this.load(market);
    const first = pts[0]?.t ?? Number.POSITIVE_INFINITY;
    const older = points.filter((p) => p.t < first).sort((a, b) => a.t - b.t);
    if (older.length === 0) return 0;
    const merged = [...older, ...pts].slice(-this.maxPoints);
    pts.splice(0, pts.length, ...merged);
    writeFileSync(this.file(market), merged.map((p) => JSON.stringify(p)).join("\n") + "\n");
    return older.length;
  }

  get(market: string, sinceMs = 0): PricePoint[] {
    return this.load(market).filter((p) => p.t >= sinceMs);
  }
}
