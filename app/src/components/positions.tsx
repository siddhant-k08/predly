"use client";

import { marketParams } from "@/lib/risk";
import type { Account } from "@solana/kit";
import { parseUsd, vaultMath, type Position } from "@solpred/sdk";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { runServerTx } from "@/lib/api";
import { amount, cents, cn, COLLATERAL, dateTime, formatLeverage, money, pct, signedAmount } from "@/lib/format";
import { marketFreshness } from "@/lib/freshness";
import { priceLimit } from "@/lib/limits";
import { priceForSize } from "@/lib/sizing";
import { useServiceConfig } from "@/lib/hooks";
import type { ConfigParamsDto, MarketDto } from "@/lib/types";
import { PENDING_TOAST, txErrorToast, useToast } from "./toast";
import { Button, focusRing, Input, Label } from "./ui";
import type { AppWallet } from "./wallet";
import { isResolved, isTrading } from "@/lib/phase";

const PARTS = [25, 50, 100] as const;
type Part = (typeof PARTS)[number];

function HealthBar({ mark, trigger, belowThreshold, label }: {
  mark: bigint | null;
  trigger: bigint;
  belowThreshold: boolean;
  label: string;
}) {
  if (mark === null) return <div className="h-1.5 rounded-full bg-muted" role="img" aria-label={label} />;
  const buffer = belowThreshold || mark <= 0n ? 0 : Math.max(0, Number(mark - trigger) / Number(mark));
  const tone = belowThreshold || buffer <= 0.03 ? "bg-no" : buffer <= 0.1 ? "bg-warning" : "bg-yes";
  return (
    <div role="meter" aria-label="Price buffer above liquidation" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(buffer * 100)} aria-valuetext={belowThreshold ? label : `${pct(buffer)} price buffer above liquidation`} className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full transition-[width] duration-300 ease-out-quart", tone)} style={{ width: `${Math.max(4, buffer * 100)}%` }} />
    </div>
  );
}

function Cell({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 bg-card px-4 py-3">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1.5 truncate font-mono text-sm tabular-nums">{children}</dd>
      {hint && <dd className="mt-0.5 truncate text-xs text-subtle">{hint}</dd>}
    </div>
  );
}

export function PositionCard({
  pos,
  market,
  params,
  wallet,
  now,
}: {
  pos: Pick<Account<Position>, "address" | "data">;
  market: MarketDto | undefined;
  params: ConfigParamsDto;
  wallet: AppWallet;
  now: number;
}) {
  params = marketParams(params, market);
  const id = useId();
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<"close" | "margin" | null>(null);
  const [part, setPart] = useState<Part>(100);
  const [topUp, setTopUp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { data: cfg } = useServiceConfig();
  const freshness = marketFreshness(market, cfg?.quoteTtlSecs, now);

  const d = pos.data;
  const side = d.outcome === 0 ? market?.yes : market?.no;
  const mark = side?.mark ? BigInt(side.mark) : null;
  const health = mark !== null ? vaultMath.positionHealth(d, mark, BigInt(Math.floor(now)), params) : null;
  const closeBase = side?.closePrice ? BigInt(side.closePrice) : mark;
  const closePrice = priceForSize("close", side ?? undefined, closeBase, d.shares, cfg?.markNotionalUsd, cfg?.maxMarkDiscount)?.price ?? closeBase;
  const closeHealth = closePrice !== null ? vaultMath.positionHealth(d, closePrice, BigInt(Math.floor(now)), params) : null;
  const paidInFull = vaultMath.fullyPaid(d.margin, d.openFee, d.holdingFeePaid, d.shares, d.entryPrice);
  const liq = paidInFull
    ? 0n
    : vaultMath.liquidationPrice(
        d.margin, d.shares, d.entryPrice, BigInt(params.maintMarginBps),
        vaultMath.holdingFee(d.notional, BigInt(params.holdingFeeBpsPerDay), d.lastFeeTs, BigInt(Math.floor(now))),
        vaultMath.liqFloorOf(params, d.entryPrice),
      );
  const canReduce = cfg?.features?.reduce !== false;
  const closeShares = part === 100 || !canReduce ? d.shares : (d.shares * BigInt(part)) / 100n;
  const partial = (() => {
    if (part === 100 || !canReduce || closeBase === null) return null;
    try {
      const price = priceForSize("close", side ?? undefined, closeBase, closeShares, cfg?.markNotionalUsd, cfg?.maxMarkDiscount)?.price ?? closeBase;
      const [sliceMargin, sliceNotional] = vaultMath.reduceSlice(d.margin, d.shares, d.entryPrice, d.notional, closeShares);
      if (d.margin - sliceMargin < BigInt(params.minMargin)) return { blocked: `Leaves less than the ${money(params.minMargin)} minimum margin` };
      const fee = vaultMath.holdingFee(sliceNotional, BigInt(params.holdingFeeBpsPerDay), d.lastFeeTs, BigInt(Math.floor(now)));
      const c = vaultMath.closeAmounts(sliceMargin, closeShares, d.entryPrice, price, fee, BigInt(params.profitFeeBps), BigInt(params.protocolShareBps));
      return { value: c.toTrader, price };
    } catch {
      return { blocked: "Too small to split" };
    }
  })();
  const open = isTrading(market);
  const liveHealth = open && !market?.paused && !freshness.stale && !market?.stale ? health : null;
  const healthLabel = paidInFull ? "Paid in full" : !liveHealth ? "No live risk estimate"
    : liveHealth.liquidatable ? "Below liquidation risk threshold"
    : `Margin ratio ${pct(Number(liveHealth.marginRatioBps) / 10_000)}`;
  const holdLeft = Math.ceil(Number(d.openedTs) + (params.minHoldSecs ?? 0) - now);
  const deposited = d.margin + d.openFee + d.holdingFeePaid;

  async function act(kind: "close" | "margin") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "close" && part < 100 && canReduce) {
        const { built, signature } = await runServerTx<{ txId: string; transaction: string; price: string; preview: { toTrader: string; pnl: string } }>(
          wallet.sign, "/tx/reduce", {
            owner: wallet.address, position: pos.address, shares: closeShares.toString(),
            ...(partial?.price !== undefined && cfg ? { minPrice: priceLimit("close", partial.price, cfg.slippageBps).toString() } : {}),
          }, { onPending: () => toast(PENDING_TOAST) },
        );
        toast({ kind: "success", title: `Closed ${part}% at ${cents(built.price)}`, body: `Received ${money(built.preview.toTrader)} (${signedAmount(built.preview.pnl)} P&L).`, signature });
        setPart(100);
      } else if (kind === "close") {
        const { built, signature } = await runServerTx<{ txId: string; transaction: string; price: string; preview: { toTrader: string; pnl: string } }>(
          wallet.sign, "/tx/close", {
            owner: wallet.address, position: pos.address,
            ...(closePrice !== null && cfg ? { minPrice: priceLimit("close", closePrice, cfg.slippageBps).toString() } : {}),
          }, { onPending: () => toast(PENDING_TOAST) },
        );
        toast({ kind: "success", title: `Closed at ${cents(built.price)}`, body: `Received ${money(built.preview.toTrader)} (${signedAmount(built.preview.pnl)} P&L).`, signature });
      } else {
        const units = parseUsd(topUp);
        const { signature } = await runServerTx(
          wallet.sign, "/tx/add-margin", { owner: wallet.address, position: pos.address, amount: units.toString() }, { onPending: () => toast(PENDING_TOAST) },
        );
        toast({ kind: "success", title: `Added ${money(units)} margin`, signature });
        setTopUp("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transaction failed");
      toast(txErrorToast(e, kind === "close" ? "Couldn't close" : "Couldn't add margin"));
    } finally {
      setBusy(null);
      void qc.invalidateQueries({ queryKey: ["positions"] });
      void qc.invalidateQueries({ queryKey: ["balance"] });
      void qc.invalidateQueries({ queryKey: ["positionHistory"] });
    }
  }

  return (
    <article aria-labelledby={`${id}-title`} className="border border-border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 px-4 py-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-mono text-xs">
            <span className={cn("font-semibold", d.outcome === 0 ? "text-yes" : "text-no")}>{d.outcome === 0 ? "YES" : "NO"}</span>
            <span className="text-foreground">{formatLeverage(d.leverageBps)}</span>
            <span className="text-subtle">opened {dateTime(d.openedTs)}</span>
          </p>
          <Link
            id={`${id}-title`}
            href={`/market/${d.market}`}
            className={cn("mt-1 block truncate rounded-sm font-medium hover:underline", focusRing)}
          >
            {market?.title ?? d.market}
          </Link>
          {market?.yesLabel && <p className="text-xs text-muted-foreground">YES if {market.yesLabel}</p>}
        </div>
        <div className="text-right">
          <p className={cn("font-mono text-lg tabular-nums", health && health.pnl > 0n && "text-yes", health && health.pnl < 0n && "text-no")}>
            {health ? signedAmount(health.pnl) : "—"}
          </p>
          <p className="eyebrow">Unrealized P&amp;L, {COLLATERAL}</p>
          {health && market?.stale && <p className="text-xs text-warning">Stale price from {dateTime(market.priceTs)}</p>}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px border-y border-border bg-border sm:grid-cols-4">
        <Cell label="Entry → mark">
          {cents(d.entryPrice)} → {cents(mark)}
        </Cell>
        <Cell label={`Size, ${COLLATERAL}`} hint={`${(Number(d.shares) / 1e6).toFixed(1)} shares`}>
          {amount(d.notional, 0)}
        </Cell>
        <Cell label={`Margin, ${COLLATERAL}`} hint={`${amount(deposited)} paid in with fees`}>
          {amount(d.margin)}
        </Cell>
        <Cell label="Liquidation" hint={paidInFull ? "paid in full" : undefined}>
          <span className={liq === 0n ? undefined : "text-warning"}>{liq === 0n ? "None" : cents(liq)}</span>
        </Cell>
      </dl>

      <div className="space-y-2 px-4 py-3">
        <div className="flex justify-between gap-4 text-xs">
          <span className="eyebrow">Health</span>
          <span className="font-mono tabular-nums text-muted-foreground">
            {healthLabel}
          </span>
        </div>
        <HealthBar mark={paidInFull ? null : liveHealth?.mark ?? null} trigger={liq} belowThreshold={liveHealth?.liquidatable ?? false} label={healthLabel} />
      </div>

      {open && market?.paused ? (
        <div role="status" className="space-y-1 border-t border-border bg-warning-soft px-4 py-3 text-xs">
          <p className="font-medium text-foreground">Closing is paused, and so are liquidations.</p>
          <p className="text-muted-foreground">{market.paused}</p>
        </div>
      ) : open ? (
        <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-end">
          <form
            className="flex flex-1 items-end gap-2 sm:max-w-sm"
            onSubmit={(e) => {
              e.preventDefault();
              void act("margin");
            }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor={`${id}-topup`}>Add margin, {COLLATERAL}</Label>
              <Input id={`${id}-topup`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={topUp} onChange={(e) => setTopUp(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" loading={busy === "margin"} disabled={!topUp || busy !== null}>
              Add
            </Button>
          </form>
          <div className="flex flex-wrap items-end justify-end gap-2 sm:ml-auto sm:flex-nowrap">
            {canReduce && <div role="radiogroup" aria-label="How much to close" className="flex rounded-md border border-border p-0.5">
              {PARTS.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={part === v}
                  onClick={() => setPart(v)}
                  className={cn(
                    "h-9 rounded-sm px-2.5 font-mono text-xs tabular-nums transition-colors duration-150 ease-out-quart",
                    focusRing,
                    part === v ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {v === 100 ? "All" : `${v}%`}
                </button>
              ))}
            </div>}
            <Button
              variant="primary"
              onClick={() => void act("close")}
              loading={busy === "close"}
              disabled={busy !== null || !side?.tradable || freshness.stale || holdLeft > 0 || (partial !== null && "blocked" in partial)}
              title={partial !== null && "blocked" in partial ? partial.blocked : undefined}
            >
              {holdLeft > 0
                ? `Can close in ${holdLeft}s`
                : partial !== null
                  ? "blocked" in partial
                    ? partial.blocked
                    : `Close ${part}% for ${money(partial.value)}`
                  : closeHealth
                    ? `Close for ${money(closeHealth.closeValue)}`
                    : "Close"}
            </Button>
          </div>
        </div>
      ) : (
        <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
          {market?.status === "Closed"
            ? `The source stopped trading. This position settles by itself at 1 or 0 ${COLLATERAL} a share when the result is in.`
            : isResolved(market) || market?.status === "Voided"
              ? "Market resolved. Settlement is on its way."
              : "Market unavailable."}
        </p>
      )}
      {open && !market?.paused && freshness.stale && (
        <p role="status" className="border-t border-border bg-warning-soft px-4 py-2 text-xs">
          {freshness.message("close")}
        </p>
      )}
      {error && (
        <p role="alert" className="border-t border-border px-4 py-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </article>
  );
}
