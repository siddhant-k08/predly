"use client";

import { BPS, entryMarginReason, entryRequirement, maxEntryLeverageBps, PRICE_SCALE, USD, vaultMath } from "@solpred/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Clock, Flame } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { runServerTx } from "@/lib/api";
import { cents, countdown, dateTime, parseUsd, pct, usd } from "@/lib/format";
import { marketFreshness } from "@/lib/freshness";
import { useNow, usePool, useServiceConfig, useUsdcBalance } from "@/lib/hooks";
import type { MarketDto, OpenQuote } from "@/lib/types";
import { useToast } from "./toast";
import { Button, Input, Label, Segmented } from "./ui";
import { useWallet } from "./wallet";
import { liquidationRule } from "@/lib/liquidation";

const LEVERAGE_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4];
const DEFAULT_LEVERAGE = 2;

function Row({ label, value, tone }: { label: string; value: string; tone?: "yes" | "no" | "warning" }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={
          tone === "yes" ? "font-mono tabular-nums text-yes" : tone === "no" ? "font-mono tabular-nums text-no" : tone === "warning" ? "font-mono tabular-nums text-warning" : "font-mono tabular-nums"
        }
      >
        {value}
      </dd>
    </div>
  );
}

export function TradePanel({ market }: { market: MarketDto }) {
  const id = useId();
  const { wallet, selectBurner } = useWallet();
  const { data: cfg } = useServiceConfig();
  const { data: pool } = usePool();
  const { data: balance } = useUsdcBalance(wallet?.address);
  const toast = useToast();
  const qc = useQueryClient();
  const now = useNow();

  const [outcome, setOutcome] = useState<0 | 1>(0);
  const [amount, setAmount] = useState("100");
  const [levIdx, setLevIdx] = useState(LEVERAGE_STEPS.indexOf(DEFAULT_LEVERAGE));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const params = cfg?.params;
  const protocolMaxBps = params ? params.maxLeverageBps : 40_000;
  const side = outcome === 0 ? market.yes : market.no;
  const priceStr = side?.openPrice ?? side?.mark;
  const price = priceStr ? BigInt(priceStr) : null;

  const marginIn = useMemo(() => {
    try {
      return parseUsd(amount);
    } catch {
      return null;
    }
  }, [amount]);

  const lpAssets = pool ? BigInt(pool.lpAssets) : null;
  const sizeIn = marginIn !== null && marginIn > 0n ? marginIn : USD * 100n;
  const marginMaxBps =
    params && price !== null && lpAssets !== null
      ? maxEntryLeverageBps(LEVERAGE_STEPS.map((s) => BigInt(Math.round(s * 10_000))), params, market, lpAssets, now, sizeIn, price)
      : null;
  const marketMaxBps = marginMaxBps !== null ? Number(marginMaxBps) : protocolMaxBps;
  const marginCap = marketMaxBps < protocolMaxBps;
  const marginCapReason = (() => {
    if (!marginCap || !params || price === null || lpAssets === null) return "";
    try {
      const atMax = entryRequirement(params, market, lpAssets, now, sizeIn, BigInt(protocolMaxBps), price);
      return entryMarginReason(atMax, params, market.closeTs, now);
    } catch {
      return "";
    }
  })();
  const floor = params && price !== null ? vaultMath.liqFloorOf(params, price) : 0n;
  const floorMaxBps =
    params && price !== null && floor > 0n
      ? vaultMath.maxOpenLeverageBps(
          LEVERAGE_STEPS.map((s) => BigInt(Math.round(s * 10_000))), USD * 100n, price,
          BigInt(params.openFeeBps), BigInt(params.maintMarginBps), floor,
        )
      : null;
  const priceCap = floorMaxBps !== null && Number(floorMaxBps) < marketMaxBps;
  const maxLev = (priceCap ? Number(floorMaxBps) : marketMaxBps) / 10_000;
  const steps = LEVERAGE_STEPS.filter((s) => s <= maxLev);
  const leverage = steps[Math.min(levIdx, steps.length - 1)] ?? 1;
  const pastClose = Number(market.reduceOnlyTs) <= now;

  const preview = useMemo(() => {
    if (!params || price === null || marginIn === null || marginIn === 0n) return null;
    try {
      const lev = BigInt(Math.round(leverage * 10_000));
      const o = vaultMath.openAmounts(marginIn, lev, price, BigInt(params.openFeeBps));
      const liq = vaultMath.fullyPaid(o.margin, o.openFee, 0n, o.shares, price)
        ? 0n
        : vaultMath.liquidationPrice(o.margin, o.shares, price, BigInt(params.maintMarginBps), 0n, floor);
      const win = vaultMath.closeAmounts(o.margin, o.shares, price, PRICE_SCALE, 0n, BigInt(params.profitFeeBps), BigInt(params.protocolShareBps));
      const holdPerDay = (o.notional * BigInt(params.holdingFeeBpsPerDay)) / BPS;
      const entryMarginBps =
        lpAssets !== null ? entryRequirement(params, market, lpAssets, now, marginIn, lev, price).totalBps : BigInt(params.entryMarginBps);
      return { ...o, liq, winPayout: win.toTrader, winProfit: win.toTrader - marginIn, holdPerDay, entryMarginBps };
    } catch {
      return null;
    }
  }, [params, price, marginIn, leverage, floor, lpAssets, market, now]);

  const minMargin = params ? BigInt(params.minMargin) : USD;
  const freshness = marketFreshness(market, cfg?.quoteTtlSecs, now);
  const staleMessage = !pastClose && freshness.stale ? freshness.message("open") : null;
  const problem = (() => {
    if (market.status === "ReduceOnly" || (market.status === "Active" && pastClose)) {
      return "New positions are closed: the market is reduce-only. Leveraged positions are cut to 1x before it closes.";
    }
    if (market.status !== "Active") return "This market is not open.";
    if (params?.paused) return "Trading is paused. Closing still works.";
    if (staleMessage) return staleMessage;
    if (!side?.openable) return side?.reason ? `Not tradable right now: ${side.reason}.` : "Waiting for a price.";
    if (marginIn === null) return "Enter an amount like 25 or 25.50.";
    if (marginIn < minMargin) return `Minimum margin is ${usd(minMargin)}.`;
    if (wallet && balance !== undefined && marginIn > balance) return "Not enough test USDC.";
    return null;
  })();

  async function submit() {
    if (!wallet || marginIn === null || problem) return;
    setBusy(true);
    setError(null);
    try {
      const { built, signature } = await runServerTx<OpenQuote>(wallet.sign, "/tx/open", {
        owner: wallet.address,
        market: market.address,
        outcome,
        marginIn: marginIn.toString(),
        leverageBps: Math.round(leverage * 10_000),
      });
      toast({
        kind: "success",
        title: `Opened ${leverage}x ${outcome === 0 ? "YES" : "NO"} at ${cents(built.price)}`,
        body: `Liquidation at ${cents(built.preview.liquidationPrice)}. Manage it in Portfolio.`,
        signature,
      });
      void qc.invalidateQueries({ queryKey: ["positions"] });
      void qc.invalidateQueries({ queryKey: ["balance"] });
      void qc.invalidateQueries({ queryKey: ["market", market.address] });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Transaction failed";
      setError(msg);
      toast({ kind: "error", title: "Couldn't open the position", body: msg });
    } finally {
      setBusy(false);
    }
  }

  const sideName = outcome === 0 ? "YES" : "NO";
  return (
    <form
      className="space-y-5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      aria-describedby={`${id}-rules`}
    >
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Outcome</legend>
        <Segmented
          label="Outcome"
          value={outcome}
          onChange={(v) => setOutcome(v)}
          options={[
            { value: 0 as const, tone: "yes", label: <><span>YES</span><span className="font-mono text-xs tabular-nums">{cents(market.yes?.mark)}</span></> },
            { value: 1 as const, tone: "no", label: <><span>NO</span><span className="font-mono text-xs tabular-nums">{cents(market.no?.mark)}</span></> },
          ]}
        />
        <p className="text-xs text-muted-foreground">
          {outcome === 0 ? `YES pays $1 per share if ${market.yesLabel}.` : `NO pays $1 per share if not ${market.yesLabel}.`}
        </p>
      </fieldset>

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <Label htmlFor={`${id}-margin`}>Margin (USDC)</Label>
          {wallet && (
            <button
              type="button"
              className="rounded px-1 text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => balance !== undefined && setAmount((Number(balance) / 1e6).toString())}
            >
              Balance {balance === undefined ? "…" : usd(balance)}
            </button>
          )}
        </div>
        <Input
          id={`${id}-margin`}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder="0.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-invalid={marginIn === null || undefined}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <Label htmlFor={`${id}-lev`}>Leverage</Label>
          <span className="font-mono text-sm tabular-nums">{leverage}x</span>
        </div>
        <input
          id={`${id}-lev`}
          type="range"
          min={0}
          max={steps.length - 1}
          step={1}
          value={Math.min(levIdx, steps.length - 1)}
          onChange={(e) => setLevIdx(Number(e.target.value))}
          aria-valuetext={`${leverage}x`}
          className="h-10 w-full cursor-pointer accent-[var(--primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div className="flex justify-between text-xs text-muted-foreground" aria-hidden>
          {steps.map((s) => (
            <span key={s}>{s}x</span>
          ))}
        </div>
        {priceCap && price !== null && (
          <p className="text-xs text-muted-foreground">
            Up to {maxLev}x at {cents(price)}: more leverage would put the liquidation line at the price itself, so the
            position would be liquidated as soon as it opened.
          </p>
        )}
        {marginCap && !priceCap && (
          <p className="text-xs text-muted-foreground">
            Up to {maxLev}x here now{marginCapReason ? `, because ${marginCapReason}` : ""}. The margin needed rises as the close
            nears, when prices jump, and as a market fills ({protocolMaxBps / 10_000}x otherwise).
          </p>
        )}
      </div>

      <dl className="divide-y divide-border rounded-md border border-border px-3 py-1">
        <Row label="Entry price" value={cents(price)} />
        <Row label="Position size" value={preview ? `${usd(preview.notional)} · ${(Number(preview.shares) / 1e6).toFixed(1)} sh` : "—"} />
        <Row label="Open fee" value={preview ? usd(preview.openFee) : "—"} />
        <Row
          label="Entry margin needed"
          value={preview ? `${pct(Number(preview.entryMarginBps) / 10_000)} of size` : "—"}
          tone={preview && params && Number(preview.entryMarginBps) > params.entryMarginBps ? "warning" : undefined}
        />
        <Row
          label="Liquidation price"
          value={
            !preview ? "—" : preview.liq === 0n ? "None: paid in full" : `${cents(preview.liq)} (${price ? pct((Number(price) - Number(preview.liq)) / Number(price)) : "—"} away)`
          }
          tone="warning"
        />
        <Row label={`If ${sideName} wins`} value={preview ? `${usd(preview.winPayout)} (+${usd(preview.winProfit)})` : "—"} tone={outcome === 0 ? "yes" : "no"} />
        <Row label="Holding fee" value={preview ? `${usd(preview.holdPerDay)} / day` : "—"} />
      </dl>

      <div id={`${id}-rules`} className="flex gap-2 rounded-md bg-warning-soft p-3 text-xs">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
        <div className="space-y-1">
          <p>
            <strong className="font-medium">
              {params && liquidationRule(params).keepsPct > 0 ? "Liquidation keeps part of what is left." : "Liquidation takes all remaining margin."}
            </strong>{" "}
            If {sideName} falls to {preview ? cents(preview.liq) : "the liquidation price"},{" "}
            {params ? liquidationRule(params).text : "the position is liquidated."}
          </p>
          <p>
            New positions close {dateTime(market.reduceOnlyTs)} ({countdown(market.reduceOnlyTs, now)}). Then the market is
            reduce-only: a leveraged position is cut to 1x at the mark, so it can lose at most its margin, and every position
            settles at $1 or $0 when the market resolves.
          </p>
        </div>
      </div>

      {staleMessage && (
        <div role="status" className="flex gap-2 rounded-md bg-warning-soft p-3 text-sm">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
          <p>{staleMessage}</p>
        </div>
      )}

      {wallet ? (
        <div className="space-y-2">
          <Button type="submit" size="lg" variant={outcome === 0 ? "yes" : "no"} className="w-full" loading={busy} disabled={!!problem}>
            {busy ? "Confirming…" : `Open ${leverage}x ${sideName}`}
          </Button>
          {problem === "Not enough test USDC." && (
            <p className="text-xs text-muted-foreground">
              <Link href="/faucet" className="text-primary underline-offset-2 hover:underline">Get test USDC</Link> first.
            </p>
          )}
          {problem && problem !== "Not enough test USDC." && problem !== staleMessage && (
            <p className="text-xs text-muted-foreground">{problem}</p>
          )}
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
      ) : (
        <Button type="button" size="lg" className="w-full" onClick={() => void selectBurner()}>
          <Flame className="h-4 w-4" aria-hidden />
          Use burner wallet to trade
        </Button>
      )}
    </form>
  );
}
