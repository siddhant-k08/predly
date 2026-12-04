"use client";

import { BPS, parseUsd, vaultMath } from "@solpred/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { Flame } from "lucide-react";
import { useId, useState } from "react";
import { Sparkline } from "@/components/sparkline";
import { PENDING_TOAST, txErrorToast, useToast } from "@/components/toast";
import { Button, Card, CardHeader, ErrorState, focusRing, Input, Label, PageHeader, Skeleton, Stat, StatStrip } from "@/components/ui";
import { useWallet } from "@/components/wallet";
import { runServerTx } from "@/lib/api";
import { amount, cn, COLLATERAL, money, signedAmount } from "@/lib/format";
import { useLpBalance, useLpQuote, usePool, usePoolHistory, useServiceConfig, useStats, useUsdcBalance } from "@/lib/hooks";

const SLIPPAGE_BPS = 50n;
const lpUnits = (shares: bigint) => (Number(shares) / 1e6).toFixed(2);

export default function EarnPage() {
  const id = useId();
  const { wallet, selectBurner } = useWallet();
  const pool = usePool();
  const { data: cfg } = useServiceConfig();
  const { data: history } = usePoolHistory();
  const { data: stats } = useStats();
  const { data: usdc } = useUsdcBalance(wallet?.address);
  const { data: lp } = useLpBalance(wallet?.address);
  const toast = useToast();
  const qc = useQueryClient();
  const [deposit, setDeposit] = useState("");
  const [withdraw, setWithdraw] = useState("");
  const [busy, setBusy] = useState<"deposit" | "withdraw" | null>(null);
  const [error, setError] = useState<{ kind: "deposit" | "withdraw"; msg: string } | null>(null);

  const p = pool.data;
  const { data: quote } = useLpQuote();
  const depositPrice = quote ? BigInt(quote.depositPrice) : null;
  const withdrawPrice = quote ? BigInt(quote.withdrawPrice) : null;
  const sharePrice = depositPrice !== null ? (depositPrice * 1_000_000n) / vaultMath.LP_PRICE_SCALE : p ? vaultMath.lpSharePrice(p.lpAssets, p.lpSupply) : null;
  const myValue =
    lp !== undefined && withdrawPrice !== null
      ? vaultMath.lpUsdcAtPrice(lp, withdrawPrice)
      : p && lp !== undefined
        ? vaultMath.lpAssetsForShares(lp, p.lpAssets, p.lpSupply)
        : null;
  const maxWithdraw = myValue !== null && p ? (myValue < p.free ? myValue : p.free) : null;

  async function run(kind: "deposit" | "withdraw") {
    if (!wallet || !p) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "deposit") {
        const units = parseUsd(deposit);
        if (depositPrice === null) throw new Error("Waiting for the pool's share price");
        const minShares = (vaultMath.lpSharesAtPrice(units, depositPrice) * (BPS - SLIPPAGE_BPS)) / BPS;
        const { built, signature } = await runServerTx<{ txId: string; transaction: string; preview: { shares: string } }>(
          wallet.sign, "/tx/lp-deposit", { owner: wallet.address, amount: units.toString(), minShares: minShares.toString() }, { onPending: () => toast(PENDING_TOAST) },
        );
        toast({ kind: "success", title: `Deposited ${money(units)}`, body: `Received ${lpUnits(BigInt(built.preview.shares))} LP shares.`, signature });
        setDeposit("");
      } else {
        const units = parseUsd(withdraw);
        if (withdrawPrice === null) throw new Error("Waiting for the pool's share price");
        let shares = vaultMath.lpSharesAtPrice(units, withdrawPrice);
        if (lp !== undefined && shares > lp) shares = lp;
        if (shares <= 0n) throw new Error("Amount is too small");
        const minUsdc = (vaultMath.lpUsdcAtPrice(shares, withdrawPrice) * (BPS - SLIPPAGE_BPS)) / BPS;
        const { built, signature } = await runServerTx<{ txId: string; transaction: string; preview: { amount: string } }>(
          wallet.sign, "/tx/lp-withdraw", { owner: wallet.address, shares: shares.toString(), minUsdc: minUsdc.toString() }, { onPending: () => toast(PENDING_TOAST) },
        );
        toast({ kind: "success", title: `Withdrew ${money(BigInt(built.preview.amount))}`, body: `Burned ${lpUnits(shares)} LP shares.`, signature });
        setWithdraw("");
      }
    } catch (e) {
      setError({ kind, msg: e instanceof Error ? e.message : "Transaction failed" });
      toast(txErrorToast(e, kind === "deposit" ? "Deposit failed" : "Withdraw failed"));
    } finally {
      setBusy(null);
      void qc.invalidateQueries({ queryKey: ["pool"] });
      void qc.invalidateQueries({ queryKey: ["balance"] });
    }
  }

  const sharePoints = (history ?? []).filter((h) => h.t !== null).map((h) => ({ t: h.t!, v: h.sharePrice }));
  const shareValues = sharePoints.map((s) => s.v);
  const shareSpan = shareValues.length ? Math.max(...shareValues) - Math.min(...shareValues) : 0;
  const shareDigits = shareSpan > 0 && shareSpan < 0.001 ? 6 : 4;
  const lpProfitShare = cfg ? (cfg.params.profitFeeBps * (10_000 - cfg.params.protocolShareBps)) / 1e6 : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Earn"
        description={`The LP pool takes the other side of every trade. It earns open and holding fees, ${
          lpProfitShare === null ? "a share" : `${lpProfitShare.toFixed(1).replace(/\.0$/, "")}%`
        } of trader profits and every losing or liquidated position, and pays out when traders win.`}
      />

      {pool.isLoading && <Skeleton className="h-20" />}
      {pool.error && <ErrorState title="Couldn't load the pool" error={pool.error} onRetry={() => pool.refetch()} />}
      {p && (
        <StatStrip>
          <Stat label="Pool size" value={amount(p.lpAssets, 0)} hint={`${COLLATERAL} owned by LPs`} />
          <Stat label="Reserved" value={amount(p.reserved, 0)} hint={`${COLLATERAL}, the max payout of open positions`} />
          <Stat label="Free liquidity" value={amount(p.free, 0)} hint={`${COLLATERAL} that can be withdrawn`} />
          <Stat
            label="Share price"
            value={sharePrice === null ? "—" : (Number(sharePrice) / 1e6).toFixed(4)}
            hint={
              quote && quote.unpriced > 0
                ? `${COLLATERAL} a share; ${quote.unpriced} open position${quote.unpriced === 1 ? "" : "s"} at their most conservative value, no live price`
                : quote
                  ? `${COLLATERAL} a share, with ${quote.openPositions} open positions at live prices`
                  : `${COLLATERAL} a share, ${p.openPositions} open positions`
            }
          />
        </StatStrip>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Share price" subtitle="Realized results only; open positions' P&L counts once they close" />
            <div className="p-4">
              <Sparkline points={sharePoints} label="LP share price" format={(v) => v.toFixed(shareDigits)} />
            </div>
          </Card>
          {stats && (
            <StatStrip>
              <Stat label="Volume" value={amount(stats.volume, 0)} hint={`${COLLATERAL} · ${stats.opens} positions opened`} />
              <Stat label="Fees charged" value={amount(stats.fees)} hint={`${COLLATERAL}, before the treasury and insurance shares${stats.penalties ? ` · ${amount(stats.penalties)} in penalties` : ""}`} />
              <Stat label="Liquidations" value={stats.liquidations} hint={`${stats.settlements} settled`} />
              <Stat label="Trader P&L" value={signedAmount(stats.traderPnl)} hint={`${COLLATERAL}; LPs are the other side`} />
            </StatStrip>
          )}
          <p className="border-l-2 border-border-strong pl-3 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Risk.</span> When a market jumps to 1 {COLLATERAL} a share, the winning side collects its full
            leveraged payout. Each market can reserve at most {cfg ? (cfg.params.marketCapBps / 100).toFixed(0) : 5}% of pool assets, which
            caps the loss from any single outcome. Reserved funds can&apos;t be withdrawn until those positions close.
          </p>
        </div>

        <Card className="h-fit lg:sticky lg:top-20">
          <CardHeader title="Your liquidity" />
          {!wallet ? (
            <div className="p-4">
              <Button className="w-full" onClick={() => void selectBurner()}>
                <Flame className="h-4 w-4" aria-hidden /> Use burner wallet
              </Button>
            </div>
          ) : (
            <div className="space-y-5 p-4">
              <div className="grid grid-cols-2 gap-4">
                <Stat label="Your LP value" value={myValue === null ? "…" : amount(myValue)} hint={lp !== undefined ? `${COLLATERAL} · ${(Number(lp) / 1e6).toFixed(2)} shares` : COLLATERAL} />
                <Stat label="In your wallet" value={usdc === undefined ? "…" : amount(usdc)} hint={COLLATERAL} />
              </div>

              <form className="space-y-2 border-t border-border pt-4" onSubmit={(e) => { e.preventDefault(); void run("deposit"); }}>
                <Label htmlFor={`${id}-dep`}>Deposit, {COLLATERAL}</Label>
                <div className="flex gap-2">
                  <Input id={`${id}-dep`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
                  <Button type="submit" loading={busy === "deposit"} disabled={!deposit || busy !== null}>Deposit</Button>
                </div>
                {error?.kind === "deposit" && <p role="alert" className="text-xs text-destructive">{error.msg}</p>}
              </form>

              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run("withdraw"); }}>
                <div className="flex items-baseline justify-between">
                  <Label htmlFor={`${id}-wd`}>Withdraw, {COLLATERAL}</Label>
                  {maxWithdraw !== null && maxWithdraw > 0n && (
                    <button
                      type="button"
                      className={cn("rounded-sm font-mono text-xs tabular-nums text-muted-foreground transition-colors duration-150 ease-out-quart hover:text-foreground", focusRing)}
                      onClick={() => setWithdraw((Number(maxWithdraw) / 1e6).toFixed(6))}
                    >
                      Max {amount(maxWithdraw)}
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Input id={`${id}-wd`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={withdraw} onChange={(e) => setWithdraw(e.target.value)} />
                  <Button type="submit" variant="secondary" loading={busy === "withdraw"} disabled={!withdraw || busy !== null}>Withdraw</Button>
                </div>
                <p className="text-xs text-subtle">Only free liquidity can leave the pool.</p>
                {quote && quote.unpriced > 0 && (
                  <p className="border-l-2 border-warning pl-3 text-xs text-muted-foreground">
                    Open positions have no live price{cfg?.dataRights?.paused ? " while trading is paused" : ""}, so the share price counts each
                    one at its worst case for you: deposits pay as if every trader lost, withdrawals receive as if every trader won. Both use
                    on-chain values only.
                  </p>
                )}
                {error?.kind === "withdraw" && <p role="alert" className="text-xs text-destructive">{error.msg}</p>}
              </form>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
