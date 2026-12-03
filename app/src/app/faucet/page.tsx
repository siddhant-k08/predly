"use client";

import { USD } from "@solpred/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { Droplets, ExternalLink, Flame } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useToast } from "@/components/toast";
import { Button, Card, CardHeader, Stat } from "@/components/ui";
import { useWallet } from "@/components/wallet";
import { runServerTx } from "@/lib/api";
import { usd } from "@/lib/format";
import { useServiceConfig, useUsdcBalance } from "@/lib/hooks";

const AMOUNTS = [100n, 500n, 1_000n];

export default function FaucetPage() {
  const { wallet, selectBurner } = useWallet();
  const { data: cfg } = useServiceConfig();
  const { data: balance } = useUsdcBalance(wallet?.address);
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<bigint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const limit = cfg ? BigInt(cfg.params.faucetDailyLimit) : 1_000n * USD;

  async function claim(amount: bigint) {
    if (!wallet) return;
    setBusy(amount);
    setError(null);
    try {
      const { signature } = await runServerTx(wallet.sign, "/tx/faucet", { owner: wallet.address, amount: (amount * USD).toString() });
      toast({ kind: "success", title: `Received ${usd(amount * USD, 0)} test USDC`, signature });
      void qc.invalidateQueries({ queryKey: ["balance"] });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Faucet failed";
      setError(msg);
      toast({ kind: "error", title: "Faucet failed", body: msg });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Faucet</h1>
        <p className="text-sm text-muted-foreground">
          Test USDC for devnet. It has no value. Each wallet can claim up to {usd(limit, 0)} per day.
        </p>
      </div>

      <Card>
        <CardHeader title="Test USDC" subtitle="Minted by the program's faucet instruction." />
        <div className="space-y-4 p-4">
          {wallet ? (
            <>
              <Stat label="Your balance" value={balance === undefined ? "…" : usd(balance)} />
              <div className="grid grid-cols-3 gap-2">
                {AMOUNTS.filter((a) => a * USD <= limit).map((a) => (
                  <Button key={a.toString()} variant={a === 1_000n ? "primary" : "secondary"} loading={busy === a} disabled={busy !== null} onClick={() => void claim(a)}>
                    <Droplets className="h-4 w-4" aria-hidden /> {usd(a * USD, 0)}
                  </Button>
                ))}
              </div>
              {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
              <p className="text-xs text-muted-foreground">
                Next: <Link href="/" className="text-primary hover:underline">pick a market</Link> or{" "}
                <Link href="/earn" className="text-primary hover:underline">provide liquidity</Link>.
              </p>
            </>
          ) : (
            <Button className="w-full" onClick={() => void selectBurner()}>
              <Flame className="h-4 w-4" aria-hidden /> Use burner wallet
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Test SOL" />
        <div className="space-y-2 p-4 text-sm">
          <p className="text-muted-foreground">
            You don&apos;t need SOL: the backend pays network fees and account rent for every transaction you make here.
            If you want devnet SOL for your own wallet anyway:
          </p>
          <a href="https://faucet.solana.com" target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1 text-primary hover:underline">
            Open the Solana devnet faucet <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </div>
      </Card>
    </div>
  );
}
