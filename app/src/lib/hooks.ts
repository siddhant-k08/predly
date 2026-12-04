"use client";

import { address, getBase64Encoder, type Address } from "@solana/kit";
import {
  createRpc,
  decodePositionData,
  fetchPositions,
  fetchTokenBalance,
  findAta,
  loadPool,
  loadProtocol,
  poolSnapshot,
} from "@solpred/sdk";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ApiError, getJson, INDEXER_URL, PRICE_URL } from "./api";
import type {
  LpQuoteDto,
  MarketDto,
  PoolHistoryPoint,
  PositionHistoryDto,
  PricePoint,
  ServiceConfig,
  SignedPriceDto,
  StatsDto,
  TradeEventDto,
} from "./types";

const PUBLIC_RPC: Record<string, string> = {
  "solana:devnet": "https://api.devnet.solana.com",
  "solana:testnet": "https://api.testnet.solana.com",
  "solana:mainnet": "https://api.mainnet-beta.solana.com",
};

export function useServiceConfig() {
  return useQuery({
    queryKey: ["config"],
    queryFn: () => getJson<ServiceConfig>(`${PRICE_URL}/config`),
    staleTime: 60_000,
    retry: 2,
  });
}

export function useRpc() {
  const { data } = useServiceConfig();
  const url = process.env.NEXT_PUBLIC_RPC_URL ?? data?.rpcUrl ?? PUBLIC_RPC[process.env.NEXT_PUBLIC_SOLANA_CHAIN ?? "solana:devnet"];
  return useMemo(() => (url ? createRpc(url, { retries: 1, timeoutMs: 10_000 }, { maxPerSecond: 2 }) : null), [url]);
}

export function useMarkets() {
  return useQuery({
    queryKey: ["markets"],
    queryFn: () => getJson<MarketDto[]>(`${PRICE_URL}/markets`).then((list) => {
      const receivedAt = Date.now();
      return list.map((m) => ({ ...m, receivedAt }));
    }),
    refetchInterval: 3_000,
  });
}

export function useMarket(addr: string | undefined) {
  return useQuery({
    queryKey: ["market", addr],
    queryFn: () => getJson<MarketDto>(`${PRICE_URL}/markets/${addr}`).then((m) => ({ ...m, receivedAt: Date.now() })),
    enabled: !!addr,
    refetchInterval: 2_000,
  });
}

export function usePriceHistory(addr: string | undefined) {
  return useQuery({
    queryKey: ["history", addr],
    queryFn: () => getJson<PricePoint[]>(`${PRICE_URL}/history?market=${addr}`),
    enabled: !!addr,
    refetchInterval: 15_000,
  });
}

export function usePositions(owner: Address | undefined) {
  const rpc = useRpc();
  const { data: cfg } = useServiceConfig();
  return useQuery({
    queryKey: ["positions", owner, PRICE_URL],
    queryFn: async () => {
      try {
        const rows = await getJson<{ address: string; data: string }[]>(`${PRICE_URL}/positions?owner=${owner}`);
        return rows.map(row => ({
          address: address(row.address),
          data: decodePositionData(getBase64Encoder().encode(row.data)),
        }));
      } catch (e) {
        // Older backends do not serve /positions during a rolling deployment.
        if (e instanceof ApiError && e.status === 404 && rpc && cfg)
          return fetchPositions(rpc, { owner }, address(cfg.programId));
        throw e;
      }
    },
    enabled: !!owner,
    staleTime: 4_000,
    retry: false,
    refetchInterval: query => query.state.error ? 15_000 : 4_000,
  });
}

const bytes = (base64: string) => getBase64Encoder().encode(base64);
const backendLacks = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 0);

export function usePool() {
  const rpc = useRpc();
  const { data: cfg } = useServiceConfig();
  return useQuery({
    queryKey: ["pool", PRICE_URL],
    queryFn: async () => {
      try {
        const p = await getJson<{ slot: string; pool: string; lpMint: string; vault: string | null }>(`${PRICE_URL}/pool`);
        return poolSnapshot(bytes(p.pool), bytes(p.lpMint), p.vault === null ? null : bytes(p.vault), BigInt(p.slot));
      } catch (e) {
        if (backendLacks(e) && rpc && cfg) return loadPool(rpc, address(cfg.programId));
        throw e;
      }
    },
    enabled: !!cfg,
    staleTime: 5_000,
    retry: false,
    refetchInterval: 5_000,
  });
}

type Balances = { usdc: bigint; lp: bigint };

function useBalances<T>(owner: Address | undefined, pick: (balances: Balances) => T) {
  const rpc = useRpc();
  const qc = useQueryClient();
  const { usdcMint, lpMint } = useMints();
  const queryKey = ["balance", owner, PRICE_URL, usdcMint, lpMint];
  return useQuery({
    queryKey,
    queryFn: async (): Promise<Balances> => {
      const fresh = qc.getQueryState(queryKey)?.isInvalidated ? "&fresh=1" : "";
      try {
        const b = await getJson<{ usdc: string; lp: string }>(`${PRICE_URL}/balances?owner=${owner}${fresh}`);
        return { usdc: BigInt(b.usdc), lp: BigInt(b.lp) };
      } catch (e) {
        if (!backendLacks(e) || !rpc) throw e;
        const read = async (mint: Address) => fetchTokenBalance(rpc, await findAta(owner!, mint));
        const [usdc, lp] = await Promise.all([read(usdcMint!), read(lpMint!)]);
        return { usdc, lp };
      }
    },
    enabled: !!owner && !!usdcMint && !!lpMint,
    select: pick,
    staleTime: 15_000,
    retry: false,
    refetchInterval: (query) => query.state.error ? 30_000 : 15_000,
  });
}

function useMints(): { usdcMint?: Address; lpMint?: Address } {
  const { data: cfg, isError } = useServiceConfig();
  const rpc = useRpc();
  const { data: onChain } = useQuery({
    queryKey: ["protocolFromChain"],
    queryFn: () => loadProtocol(rpc!),
    enabled: !cfg && isError && !!rpc,
    staleTime: Infinity,
  });
  return { usdcMint: (cfg?.usdcMint as Address | undefined) ?? onChain?.usdcMint, lpMint: (cfg?.lpMint as Address | undefined) ?? onChain?.lpMint };
}

export function useUsdcBalance(owner: Address | undefined) {
  return useBalances(owner, (b) => b.usdc);
}

export function useLpBalance(owner: Address | undefined) {
  return useBalances(owner, (b) => b.lp);
}

export const HISTORY_PAGE = 200;

export function usePositionHistory(owner: Address | undefined) {
  return useQuery({
    queryKey: ["positionHistory", owner],
    queryFn: () => getJson<PositionHistoryDto[]>(`${INDEXER_URL}/api/positions/history?owner=${owner}&limit=${HISTORY_PAGE}`),
    enabled: !!owner,
    refetchInterval: 8_000,
  });
}

export function useEarlierHistory(owner: Address | undefined, firstPage: PositionHistoryDto[] | undefined) {
  // The history view is keyed by wallet. Requests from an unmounted view
  // cannot update the next wallet's pages.
  const [pages, setPages] = useState<PositionHistoryDto[][] | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "end" | "error">("idle");
  const first = pages?.[0] ?? firstPage ?? [];
  const rows = pages?.flat() ?? first;

  async function loadEarlier() {
    const asOf = first[0]?.lastSlot;
    const cursor = rows.at(-1);
    if (!owner || asOf === undefined || cursor?.lastSlot === undefined || status === "loading") return;
    // Freeze page one before starting the request, including when it fails
    // and is retried while the live first-page query continues polling.
    setPages(pages ?? [first]);
    setStatus("loading");
    try {
      const page = await getJson<PositionHistoryDto[]>(
        `${INDEXER_URL}/api/positions/history?owner=${owner}&limit=${HISTORY_PAGE}&before=${cursor.lastSlot}:${cursor.position}&asOf=${asOf}`,
      );
      setPages([...(pages ?? [first]), page]);
      setStatus(page.length < HISTORY_PAGE ? "end" : "idle");
    } catch {
      setStatus("error");
    }
  }

  function showLatest() {
    setPages(null);
    setStatus("idle");
  }

  return { rows, status, loadEarlier, pinned: pages !== null, showLatest, mayHaveMore: first.length >= HISTORY_PAGE && status !== "end" };
}

export function usePoolHistory() {
  return useQuery({
    queryKey: ["poolHistory"],
    queryFn: () => getJson<PoolHistoryPoint[]>(`${INDEXER_URL}/api/pool/history`),
    refetchInterval: 15_000,
  });
}

export function useStats() {
  return useQuery({
    queryKey: ["stats"],
    queryFn: () => getJson<StatsDto>(`${INDEXER_URL}/api/stats`),
    refetchInterval: 15_000,
  });
}

export function useTrades(market: string | undefined) {
  return useQuery({
    queryKey: ["trades", market],
    queryFn: () => getJson<TradeEventDto[]>(`${INDEXER_URL}/api/trades?market=${market}&limit=25`),
    enabled: !!market,
    refetchInterval: 6_000,
  });
}

export function useRecentTrades(limit = 300) {
  return useQuery({
    queryKey: ["recentTrades", limit],
    queryFn: () => getJson<TradeEventDto[]>(`${INDEXER_URL}/api/trades?limit=${limit}`),
    refetchInterval: 30_000,
  });
}

export function useSignedPrices(market: string | undefined) {
  return useQuery({
    queryKey: ["signedPrices", market],
    queryFn: () => getJson<SignedPriceDto[]>(`${PRICE_URL}/signed-prices?market=${market}`),
    enabled: !!market,
    refetchInterval: 10_000,
  });
}

export function useNow(ms = 1_000): number {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function useLpQuote() {
  return useQuery({
    queryKey: ["pool", "quote"],
    queryFn: () => getJson<LpQuoteDto>(`${PRICE_URL}/lp/quote`),
    refetchInterval: 10_000,
  });
}
