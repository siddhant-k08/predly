"use client";

import { parseUsd, vaultMath } from "@solpred/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { Flame, Info } from "lucide-react";
import { useId, useState } from "react";
import { Sparkline } from "@/components/sparkline";
import { useToast } from "@/components/toast";
import { Button, Card, CardHeader, ErrorState, Input, Label, Skeleton, Stat } from "@/components/ui";
import { useWallet } from "@/components/wallet";
import { runServerTx } from "@/lib/api";
import { signedUsd, usd } from "@/lib/format";
import { useLpBalance, usePool, usePoolHistory, useServiceConfig, useStats, useUsdcBalance } from "@/lib/hooks";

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
  const sharePrice = p ? vaultMath.lpSharePrice(p.lpAssets, p.lpSupply) : null;
  const myValue = p && lp !== undefined ? vaultMath.lpAssetsForShares(lp, p.lpAssets, p.lpSupply) : null;
  const maxWithdraw = myValue !== null && p ? (myValue < p.free ? myValue : p.free) : null;

  async function run(kind: "deposit" | "withdraw") {
    if (!wallet || !p) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "deposit") {
        const amount = parseUsd(deposit);
        const { signature } = await runServerTx(wallet.sign, "/tx/lp-deposit", { owner: wallet.address, amount: amount.toString() });
        toast({ kind: "success", title: `Deposited ${usd(amount)}`, signature });
        setDeposit("");
      } else {
        const amount = parseUsd(withdraw);
        let shares = (amount * (p.lpSupply + 1_000_000n)) / (p.lpAssets + 1_000_000n);
        if (lp !== undefined && shares > lp) shares = lp;
        if (shares <= 0n) throw new Error("Amount is too small");
        const { signature } = await runServerTx(wallet.sign, "/tx/lp-withdraw", { owner: wallet.address, shares: shares.toString() });
        toast({ kind: "success", title: `Withdrew about ${usd(vaultMath.lpAssetsForShares(shares, p.lpAssets, p.lpSupply))}`, signature });
        setWithdraw("");
      }
      void qc.invalidateQueries({ queryKey: ["pool"] });
      void qc.invalidateQueries({ queryKey: ["balance"] });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Transaction failed";
      setError({ kind, msg });
      toast({ kind: "error", title: kind === "deposit" ? "Deposit failed" : "Withdraw failed", body: msg });
    } finally {
      setBusy(null);
    }
  }

  const sharePoints = (history ?? []).filter((h) => h.t !== null).map((h) => ({ t: h.t!, v: h.sharePrice }));
  const lpProfitShare = cfg ? (cfg.params.profitFeeBps * (10_000 - cfg.params.protocolShareBps)) / 1e6 : null;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Earn</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Liquidity providers take the other side of every trade. The pool earns open and holding fees,{" "}
          {lpProfitShare === null ? "a share" : `${lpProfitShare.toFixed(1).replace(/\.0$/, "")}%`} of trader profits and every
          losing or liquidated position, and pays out when traders win.
        </p>
      </div>

      {pool.isLoading && <Skeleton className="h-28" />}
      {pool.error && <ErrorState title="Couldn't load the pool" error={pool.error} onRetry={() => pool.refetch()} />}
      {p && (
        <Card className="grid grid-cols-2 gap-4 p-4 md:grid-cols-4">
          <Stat label="Pool size" value={usd(p.lpAssets, 0)} hint="USDC owned by LPs" />
          <Stat label="Reserved" value={usd(p.reserved, 0)} hint="max payouts of open positions" />
          <Stat label="Free liquidity" value={usd(p.free, 0)} hint="can be withdrawn" />
          <Stat label="Share price" value={sharePrice === null ? "—" : `$${(Number(sharePrice) / 1e6).toFixed(4)}`} hint={`${p.openPositions} open positions`} />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Share price" subtitle="Realised results only: open positions' unrealised P&L is not counted yet." />
            <div className="p-4">
              <Sparkline points={sharePoints} label="LP share price" format={(v) => `$${v.toFixed(4)}`} />
            </div>
          </Card>
          {stats && (
            <Card className="grid grid-cols-2 gap-4 p-4 md:grid-cols-4">
              <Stat label="Volume" value={usd(stats.volume, 0)} hint={`${stats.opens} positions opened`} />
              <Stat label="Fees to pool" value={usd(stats.fees)} />
              <Stat label="Liquidations" value={stats.liquidations} hint={`${stats.settlements} settled`} />
              <Stat label="Trader P&L" value={signedUsd(stats.traderPnl)} hint="LPs are on the other side" />
            </Card>
          )}
          <div className="flex gap-2 rounded-md border border-border p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <p>
              Risk: when a market jumps to $1 the winning side collects its full leveraged payout. Each market can reserve
              at most {cfg ? (cfg.params.marketCapBps / 100).toFixed(0) : 5}% of pool assets, which caps the damage from any
              single outcome. Reserved funds cannot be withdrawn until those positions close.
            </p>
          </div>
        </div>

        <Card className="h-fit">
          <CardHeader title="Your liquidity" />
          {!wallet ? (
            <div className="p-4">
              <Button className="w-full" onClick={() => void selectBurner()}>
                <Flame className="h-4 w-4" aria-hidden /> Use burner wallet
              </Button>
            </div>
          ) : (
            <div className="space-y-6 p-4">
              <div className="grid grid-cols-2 gap-4">
                <Stat label="Your LP value" value={myValue === null ? "…" : usd(myValue)} hint={lp !== undefined ? `${(Number(lp) / 1e6).toFixed(2)} shares` : undefined} />
                <Stat label="Wallet USDC" value={usdc === undefined ? "…" : usd(usdc)} />
              </div>

              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run("deposit"); }}>
                <Label htmlFor={`${id}-dep`}>Deposit USDC</Label>
                <div className="flex gap-2">
                  <Input id={`${id}-dep`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
                  <Button type="submit" loading={busy === "deposit"} disabled={!deposit || busy !== null}>Deposit</Button>
                </div>
                {error?.kind === "deposit" && <p role="alert" className="text-xs text-destructive">{error.msg}</p>}
              </form>

              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run("withdraw"); }}>
                <div className="flex items-baseline justify-between">
                  <Label htmlFor={`${id}-wd`}>Withdraw USDC</Label>
                  {maxWithdraw !== null && maxWithdraw > 0n && (
                    <button type="button" className="rounded px-1 text-xs text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setWithdraw((Number(maxWithdraw) / 1e6).toFixed(6))}>
                      Max {usd(maxWithdraw)}
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Input id={`${id}-wd`} inputMode="decimal" autoComplete="off" placeholder="0.00" value={withdraw} onChange={(e) => setWithdraw(e.target.value)} />
                  <Button type="submit" variant="secondary" loading={busy === "withdraw"} disabled={!withdraw || busy !== null}>Withdraw</Button>
                </div>
                <p className="text-xs text-muted-foreground">Only free liquidity can leave the pool.</p>
                {error?.kind === "withdraw" && <p role="alert" className="text-xs text-destructive">{error.msg}</p>}
              </form>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
