import type { Level } from "../mark";

export type SourceStatus = "upcoming" | "open" | "closed" | "resolved" | "voided";

export type SourceMarketInfo = {
  source: number;
  sourceId: string;
  title: string;
  yesLabel: string;
  noLabel: string;
  closeTime: number;
  status: SourceStatus;
  result?: 0 | 1;
  url: string;
  apiUrl: string;
  group?: string;
  lastYesBid?: number;
  lastYesAsk?: number;
};

export type SourceBooks = {
  yes: Level[];
  no: Level[];
  fetchedAt: number;
};

export type HistoryPoint = { t: number; yes: number | null; no: number | null };

export interface SourceAdapter {
  readonly source: number;
  readonly name: string;
  fetchMarket(sourceId: string): Promise<SourceMarketInfo>;
  fetchBooks(sourceId: string): Promise<SourceBooks>;
  fetchHistory?(sourceId: string, fromSecs: number, toSecs: number): Promise<HistoryPoint[]>;
}
