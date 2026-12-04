"use client";

import { USD } from "@solpred/sdk";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Flame } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PENDING_TOAST, txErrorToast, useToast } from "@/components/toast";
import { Button, Card, CardHeader, focusRing, PageHeader, Stat } from "@/components/ui";
import { useWallet } from "@/components/wallet";
import { runServerTx, type TxStage } from "@/lib/api";
import { amount, cn, COLLATERAL, money } from "@/lib/format";
import { useServiceConfig, useUsdcBalance } from "@/lib/hooks";

const AMOUNTS = [100n, 500n, 1_000n];

export default function FaucetPage() {
  const { wallet, selectBurner } = useWallet();
  const { data: cfg } = useServiceConfig();
  const { data: balance } = useUsdcBalance(wallet?.address);
  const toast = useToast();
  const qc = useQueryClient();
  const [stage, setStage] = useState<TxStage | null>(null);
  const [busy, setBusy] = useState<bigint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const limit = cfg ? BigInt(cfg.params.faucetDailyLimit) : 1_000n * USD;

  async function claim(whole: bigint) {
    if (!wallet) return;
    setBusy(whole);
    setError(null);
    try {
      const { signature } = await runServerTx(
        wallet.sign, "/tx/faucet", { owner: wallet.address, amount: (whole * USD).toString() }, { onStage: setStage, onPending: () => toast(PENDING_TOAST) },
      );
      toast({ kind: "success", title: `Received ${money(whole * USD, 0)}`, signature });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Faucet failed");
      toast(txErrorToast(e, "Faucet failed"));
    } finally {
      setBusy(null);
      setStage(null);
      void qc.invalidateQueries({ queryKey: ["balance"] });
    }
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Faucet"
        description={`${COLLATERAL.charAt(0).toUpperCase()}${COLLATERAL.slice(1)} has no value. Each wallet can claim up to ${money(limit, 0)} a day.`}
      />

      <div className="grid max-w-3xl items-start gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="Devnet test USDC" subtitle="Minted by the program's faucet instruction" />
          <div className="space-y-4 p-4">
            {wallet ? (
              <>
                <Stat label="Your balance" value={balance === undefined ? "…" : amount(balance)} hint={COLLATERAL} />
                <div className="grid grid-cols-3 gap-2">
                  {AMOUNTS.filter((a) => a * USD <= limit).map((a) => (
                    <Button
                      key={a.toString()}
                      variant={a === 1_000n ? "primary" : "secondary"}
                      className="font-mono tabular-nums"
                      loading={busy === a}
                      disabled={busy !== null}
                      onClick={() => void claim(a)}
                    >
                      {amount(a * USD, 0)}
                    </Button>
                  ))}
                </div>
                {stage && <p role="status" className="text-xs text-muted-foreground">{stage}</p>}
                {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
                <p className="text-xs text-muted-foreground">
                  Next:{" "}
                  <Link href="/market" className={cn("link rounded-sm", focusRing)}>
                    pick a market
                  </Link>{" "}
                  or{" "}
                  <Link href="/earn" className={cn("link rounded-sm", focusRing)}>
                    provide liquidity
                  </Link>
                  .
                </p>
              </>
            ) : (
              <Button className="w-full" onClick={() => void selectBurner()}>
                <Flame className="h-4 w-4" aria-hidden /> Use burner wallet
              </Button>
            )}
          </div>
        </Card>

        <Card className="h-fit">
          <CardHeader title="Test SOL" />
          <div className="space-y-3 p-4 text-sm">
            <p className="text-muted-foreground">
              Not needed: the backend pays network fees and rent for everything you do here. For devnet SOL in your own wallet anyway:
            </p>
            <a
              href="https://faucet.solana.com"
              target="_blank"
              rel="noreferrer"
              className={cn("link inline-flex items-center gap-1 rounded-sm text-sm", focusRing)}
            >
              Solana devnet faucet <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </div>
        </Card>
      </div>
    </div>
  );
}
