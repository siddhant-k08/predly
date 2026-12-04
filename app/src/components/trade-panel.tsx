"use client";

import { marketParams } from "@/lib/risk";
import { BPS, entryMarginReason, entryRequirement, maxEntryLeverageBps, PRICE_SCALE, USD, vaultMath } from "@solpred/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Flame } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { type TxStage, runServerTx } from "@/lib/api";
import { amount as formatAmount, cents, cn, COLLATERAL, countdown, dateTime, money, parseUsd, pct, signedAmount } from "@/lib/format";
import { marketFreshness } from "@/lib/freshness";
import { priceForSize } from "@/lib/sizing";
import { useNow, usePool, useServiceConfig, useUsdcBalance } from "@/lib/hooks";
import { priceLimit } from "@/lib/limits";
import { liquidationRule } from "@/lib/liquidation";
import { estimatedWinPayout } from "@/lib/payout";
import { pendingOpenOn, subscribePending } from "@/lib/pending-tx";
import type { MarketDto, OpenQuote } from "@/lib/types";
import { PENDING_TOAST, txErrorToast, useToast } from "./toast";
import { Button, focusRing, Input, Label, Segmented } from "./ui";
import { useWallet } from "./wallet";

const LEVERAGE_STEPS = [1, 1.5, 2, 2.5, 3, 3.5, 4];
const NOT_ENOUGH = `Not enough ${COLLATERAL}.`;
const DEFAULT_LEVERAGE = 2;

function Row({ label, value, tone, hint }: { label: string; value: string; tone?: "yes" | "no" | "warning"; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn("text-right font-mono tabular-nums", tone === "yes" && "text-yes", tone === "no" && "text-no", tone === "warning" && "text-warning")}>
        {value}
        {hint && <span className="block font-sans text-xs text-muted-foreground">{hint}</span>}
      </dd>
    </div>
  );
}

export function TradePanel({ market, initialOutcome = 0 }: { market: MarketDto; initialOutcome?: 0 | 1 }) {
  const id = useId();
  const { wallet, selectBurner } = useWallet();
  const { data: cfg } = useServiceConfig();
  const { data: pool } = usePool();
  const { data: balance } = useUsdcBalance(wallet?.address);
  const toast = useToast();
  const qc = useQueryClient();
  const now = useNow();

  const [outcome, setOutcome] = useState<0 | 1>(initialOutcome);
  const [amount, setAmount] = useState("100");
  const [levPick, setLevPick] = useState(DEFAULT_LEVERAGE);
  const [stage, setStage] = useState<TxStage | null>(null);
  const busy = stage !== null;
  const pendingOpen = useSyncExternalStore(subscribePending, () => pendingOpenOn(market.address), () => null);
  const [error, setError] = useState<string | null>(null);

  const params = marketParams(cfg?.params, market);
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
  const leverage = [...steps].reverse().find((s) => s <= levPick) ?? steps[0] ?? 1;
  const pastClose = Number(market.reduceOnlyTs) <= now;
  const capNote =
    priceCap && price !== null
      ? `Max ${maxLev}x at ${cents(price)}: more would put the liquidation line at the price itself.`
      : marginCap
        ? `Max ${maxLev}x here now${marginCapReason ? `: ${marginCapReason}` : ""}.`
        : null;

  const sized = useMemo(() => {
    if (!params || price === null || marginIn === null || marginIn === 0n) return null;
    try {
      const shares = vaultMath.openAmounts(marginIn, BigInt(Math.round(leverage * 10_000)), price, BigInt(params.openFeeBps)).shares;
      return priceForSize("open", side ?? undefined, price, shares, cfg?.markNotionalUsd, cfg?.maxMarkDiscount);
    } catch {
      return null;
    }
  }, [params, price, marginIn, leverage, side, cfg]);
  const entryPrice = sized?.price ?? price;
  const maxOpen = side?.openable && side.maxOpenNotional != null ? BigInt(side.maxOpenNotional) * USD : null;

  const preview = useMemo(() => {
    if (!params || entryPrice === null || marginIn === null || marginIn === 0n) return null;
    try {
      const lev = BigInt(Math.round(leverage * 10_000));
      const o = vaultMath.openAmounts(marginIn, lev, entryPrice, BigInt(params.openFeeBps));
      const liq = vaultMath.fullyPaid(o.margin, o.openFee, 0n, o.shares, entryPrice)
        ? 0n
        : vaultMath.liquidationPrice(o.margin, o.shares, entryPrice, BigInt(params.maintMarginBps), 0n, vaultMath.liqFloorOf(params, entryPrice));
      const win = (() => {
        try {
          const mark = side?.mark != null ? BigInt(side.mark) : entryPrice;
          return estimatedWinPayout(o, entryPrice, params, { mark, nowSecs: now, reduceOnlyTs: Number(market.reduceOnlyTs), closeTs: Number(market.closeTs) });
        } catch {
          return null;
        }
      })();
      const holdPerDay = (o.notional * BigInt(params.holdingFeeBpsPerDay)) / BPS;
      const entryMarginBps =
        lpAssets !== null ? entryRequirement(params, market, lpAssets, now, marginIn, lev, entryPrice).totalBps : BigInt(params.entryMarginBps);
      return { ...o, liq, win, holdPerDay, entryMarginBps };
    } catch {
      return null;
    }
  }, [params, entryPrice, marginIn, leverage, lpAssets, market, now, side]);

  const minMargin = params ? BigInt(params.minMargin) : USD;
  const freshness = marketFreshness(market, cfg?.quoteTtlSecs, now);
  const staleMessage = !pastClose && freshness.stale ? freshness.message("open") : null;
  const pausedNow = !!market.paused || !!params?.paused;
  const problem = (() => {
    if (market.paused) return market.paused;
    if (pendingOpen && !busy) return "Your last open on this market hasn't confirmed yet. It's being followed; you can open again once it settles.";
    if (market.status === "ReduceOnly" || (market.status === "Active" && pastClose)) {
      return "New positions are closed: the market is reduce-only. Leveraged positions are cut to 1x before it closes.";
    }
    if (market.status !== "Active") return "This market is not open.";
    if (params?.paused) return "Trading is paused. Closing still works.";
    if (staleMessage) return staleMessage;
    if (!side?.openable) return side?.reason ? `Not tradable right now: ${side.reason}.` : "Waiting for a price.";
    if (marginIn === null) return "Enter an amount like 25 or 25.50.";
    if (marginIn < minMargin) return `Minimum margin is ${money(minMargin)}.`;
    if (sized?.tooLarge) {
      return `Too large for the source book right now${maxOpen !== null ? `: up to ${money(maxOpen, 0)} of position size can open` : ""}. Lower the margin or leverage.`;
    }
    if (wallet && balance !== undefined && marginIn > balance) return NOT_ENOUGH;
    return null;
  })();

  async function submit() {
    if (!wallet || marginIn === null || problem) return;
    setStage("Preparing transaction…");
    setError(null);
    try {
      const { built, signature } = await runServerTx<OpenQuote>(wallet.sign, "/tx/open", {
        owner: wallet.address,
        market: market.address,
        outcome,
        marginIn: marginIn.toString(),
        leverageBps: Math.round(leverage * 10_000),
        ...(entryPrice !== null && cfg ? { maxPrice: priceLimit("open", entryPrice, cfg.slippageBps).toString() } : {}),
      }, { onStage: setStage, onPending: () => toast(PENDING_TOAST) });
      toast({
        kind: "success",
        title: `Opened ${leverage}x ${outcome === 0 ? "YES" : "NO"} at ${cents(built.price)}`,
        body: `Liquidation at ${cents(built.preview.liquidationPrice)}. Manage it in Portfolio.`,
        signature,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transaction failed");
      toast(txErrorToast(e, "Couldn't open the position"));
    } finally {
      setStage(null);
      void qc.invalidateQueries({ queryKey: ["positions"] });
      void qc.invalidateQueries({ queryKey: ["balance"] });
      void qc.invalidateQueries({ queryKey: ["market", market.address] });
    }
  }

  const sideName = outcome === 0 ? "YES" : "NO";
  const rule = params ? liquidationRule(params) : null;
  return (
    <form
      className="space-y-5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      aria-describedby={`${id}-rules`}
    >
      {pausedNow && (
        <p role="status" className="border-l-2 border-warning bg-warning-soft px-3 py-2 text-sm">
          New positions are paused on this market.
        </p>
      )}
      <fieldset disabled={pausedNow} className="min-w-0 space-y-5 disabled:opacity-60">
      <fieldset className="space-y-2">
        <legend className="eyebrow mb-2">Outcome</legend>
        <Segmented
          label="Outcome"
          value={outcome}
          onChange={(v) => setOutcome(v)}
          options={[
            { value: 0 as const, tone: "yes", label: <><span>YES</span><span className="font-mono tabular-nums">{cents(market.yes?.mark)}</span></> },
            { value: 1 as const, tone: "no", label: <><span>NO</span><span className="font-mono tabular-nums">{cents(market.no?.mark)}</span></> },
          ]}
        />
        <p className="text-xs text-subtle">
          {market.yesLabel ? (outcome === 0 ? `Pays 1 ${COLLATERAL} a share if ${market.yesLabel}.` : `Pays 1 ${COLLATERAL} a share if not ${market.yesLabel}.`) : `Pays 1 ${COLLATERAL} a share if ${outcome === 0 ? "YES" : "NO"} wins.`}
        </p>
      </fieldset>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between">
          <Label htmlFor={`${id}-margin`}>Margin, {COLLATERAL}</Label>
          {wallet && (
            <button
              type="button"
              className={cn("rounded-sm font-mono text-xs tabular-nums text-muted-foreground transition-colors duration-150 ease-out-quart hover:text-foreground", focusRing)}
              onClick={() => balance !== undefined && setAmount((Number(balance) / 1e6).toString())}
            >
              Balance {balance === undefined ? "…" : formatAmount(balance)}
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

      <div className="space-y-2">
        <p id={`${id}-lev`} className="eyebrow">
          Leverage
        </p>
        <div role="radiogroup" aria-labelledby={`${id}-lev`} className="grid grid-cols-7 gap-1">
          {LEVERAGE_STEPS.map((s) => {
            const allowed = s <= maxLev;
            const active = s === leverage;
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!allowed}
                onClick={() => setLevPick(s)}
                className={cn(
                  "h-10 rounded-sm border font-mono text-xs tabular-nums transition-colors duration-150 ease-out-quart",
                  focusRing,
                  active && "border-foreground bg-foreground font-semibold text-background",
                  !active && allowed && "border-border text-muted-foreground hover:border-border-strong hover:text-foreground",
                  !allowed && "cursor-not-allowed border-border/60 text-subtle/50",
                )}
              >
                {s}x
              </button>
            );
          })}
        </div>
        {capNote && <p className="text-xs text-subtle">{capNote}</p>}
      </div>
      </fieldset>

      <dl className="divide-y divide-border border-y border-border text-sm" aria-describedby={`${id}-units`}>
        <p id={`${id}-units`} className="eyebrow py-1.5">Amounts in {COLLATERAL}</p>
        <Row label="Entry price" value={sized && sized.impact > 0n ? `${cents(entryPrice)} · +${cents(sized.impact)} for size` : cents(entryPrice)} />
        <Row label="Position size" value={preview ? `${formatAmount(preview.notional)} · ${(Number(preview.shares) / 1e6).toFixed(1)} sh` : "—"} />
        <Row label="Largest size now" value={maxOpen !== null ? formatAmount(maxOpen, 0) : "—"} />
        <Row label="Open fee" value={preview ? formatAmount(preview.openFee) : "—"} />
        <Row
          label="Entry margin"
          value={preview ? `${pct(Number(preview.entryMarginBps) / 10_000)} of size` : "—"}
          tone={preview && params && Number(preview.entryMarginBps) > params.entryMarginBps ? "warning" : undefined}
        />
        <Row
          label="Liquidation"
          value={
            !preview ? "—" : preview.liq === 0n ? "None, paid in full" : `${cents(preview.liq)} · ${entryPrice ? pct((Number(entryPrice) - Number(preview.liq)) / Number(entryPrice)) : "—"} away`
          }
          tone="warning"
        />
        <Row
          label={`If ${sideName} wins`}
          value={preview?.win && marginIn !== null ? `${formatAmount(preview.win.payout)} · ${signedAmount(preview.win.payout - marginIn)}` : "—"}
          hint={preview?.win?.cutTo1x ? "after the cut to 1x before the close, at today's price" : undefined}
          tone={outcome === 0 ? "yes" : "no"}
        />
        <Row label="Holding fee" value={preview ? `${formatAmount(preview.holdPerDay)} a day` : "—"} />
      </dl>

      <div id={`${id}-rules`} className="space-y-1.5 border-l-2 border-warning/70 pl-3 text-xs">
        <p>
          <span className="font-medium">{rule && rule.keepsPct > 0 ? "Liquidation keeps part of what is left." : "Liquidation takes all remaining margin."}</span>{" "}
          <span className="text-muted-foreground">
            {pausedNow ? "New positions are paused." : `New positions close in ${countdown(market.reduceOnlyTs, now)}.`}
          </span>
        </p>
        <details className="group">
          <summary
            className={cn(
              "inline-flex cursor-pointer list-none items-center gap-1 rounded-sm text-muted-foreground transition-colors duration-150 ease-out-quart hover:text-foreground [&::-webkit-details-marker]:hidden",
              focusRing,
            )}
          >
            How liquidation and the close work
            <ChevronDown className="h-3.5 w-3.5 transition-transform duration-200 ease-out-quart group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-2 space-y-2 text-muted-foreground">
            <p>
              If {sideName} falls to {preview && preview.liq > 0n ? cents(preview.liq) : "the liquidation price"},{" "}
              {rule ? rule.text : "the position is liquidated."}
            </p>
            <p>
              New positions close {dateTime(market.reduceOnlyTs)}. Then the market is reduce-only: a leveraged position is cut to 1x at
              the mark, so it can lose at most its margin, and every share settles at 1 or 0 {COLLATERAL} when the market resolves.
            </p>
          </div>
        </details>
      </div>

      {staleMessage && (
        <p role="status" className="border-l-2 border-warning bg-warning-soft px-3 py-2 text-sm">
          {staleMessage}
        </p>
      )}

      {pausedNow ? (
        <Button type="button" size="lg" className="w-full" disabled>
          Trading paused
        </Button>
      ) : wallet ? (
        <div className="space-y-2">
          <Button type="submit" size="lg" variant={outcome === 0 ? "yes" : "no"} className="w-full" loading={busy} disabled={!!problem}>
            {stage ?? `Open ${leverage}x ${sideName}`}
          </Button>
          {problem === NOT_ENOUGH && (
            <p className="text-xs text-muted-foreground">
              <Link href="/faucet" className={cn("link rounded-sm", focusRing)}>Get {COLLATERAL}</Link> first.
            </p>
          )}
          {problem && problem !== NOT_ENOUGH && problem !== staleMessage && (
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
