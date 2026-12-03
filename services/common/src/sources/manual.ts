import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SOURCE_MANUAL } from "@solpred/sdk";
import type { Level } from "../mark";
import type { SourceAdapter, SourceBooks, SourceMarketInfo, SourceStatus } from "./types";

export type ManualMarket = {
  title: string;
  yesLabel?: string;
  noLabel?: string;
  price: number;
  spread?: number;
  depthUsd?: number;
  closeTime: number;
  status?: SourceStatus;
  result?: 0 | 1;
};

export type ManualFile = Record<string, ManualMarket>;

export function readManualFile(file: string): ManualFile {
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, "utf8")) as ManualFile;
}

export function writeManualFile(file: string, data: ManualFile): void {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(tmp, file);
}

function clampPrice(p: number): number {
  return Math.min(0.995, Math.max(0.005, Math.round(p * 1000) / 1000));
}

function synthBids(mid: number, halfSpread: number, depthUsd: number): Level[] {
  const top = Math.max(0.001, mid - halfSpread);
  const shares = [0.5, 0.3, 0.2];
  return shares.map((w, i) => {
    const price = Math.max(0.001, Math.round((top - i * 0.01) * 1000) / 1000);
    return { price, size: (depthUsd * w) / price };
  });
}

export class ManualAdapter implements SourceAdapter {
  readonly source = SOURCE_MANUAL;
  readonly name = "Test fixture";

  constructor(private readonly file: string) {}

  private get(id: string): ManualMarket {
    const m = readManualFile(this.file)[id];
    if (!m) throw Object.assign(new Error(`manual market ${id} not found in ${this.file}`), { fatal: true });
    return m;
  }

  async fetchMarket(id: string): Promise<SourceMarketInfo> {
    const m = this.get(id);
    return {
      source: this.source,
      sourceId: id,
      title: m.title,
      yesLabel: m.yesLabel ?? "Yes",
      noLabel: m.noLabel ?? "No",
      closeTime: m.closeTime,
      status: m.status ?? "open",
      result: m.result,
      url: `test://${id}`,
      apiUrl: `test://${id}`,
      group: "test",
    };
  }

  async fetchBooks(id: string): Promise<SourceBooks> {
    const m = this.get(id);
    const now = Date.now();
    const yes = clampPrice(m.price);
    const half = (m.spread ?? 0.01) / 2;
    const depth = m.depthUsd ?? 20_000;
    return { yes: synthBids(yes, half, depth), no: synthBids(1 - yes, half, depth), fetchedAt: now };
  }
}
