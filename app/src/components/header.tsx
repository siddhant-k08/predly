"use client";

import { useConnect, useWallets, type UiWallet } from "@wallet-standard/react";
import { Check, ChevronDown, Copy, Flame, KeyRound, LogOut, TrendingUp, Wallet as WalletIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn, shortAddress, usd } from "@/lib/format";
import { useServiceConfig, useUsdcBalance } from "@/lib/hooks";
import { Button } from "./ui";
import { useWallet, walletIssue } from "./wallet";

const NAV = [
  { href: "/", label: "Markets" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/earn", label: "Earn" },
  { href: "/faucet", label: "Faucet" },
];

function WalletOption({ wallet, onDone }: { wallet: UiWallet; onDone: () => void }) {
  const [connecting, connect] = useConnect(wallet);
  const { connectStandard } = useWallet();
  const [error, setError] = useState<string | null>(null);
  return (
    <li>
      <button
        type="button"
        disabled={connecting}
        onClick={async () => {
          setError(null);
          try {
            const accounts = await connect();
            const account = accounts.find((a) => !walletIssue(wallet, a)) ?? accounts[0];
            if (!account) throw new Error("No account authorized");
            connectStandard(wallet, account);
            onDone();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Connection rejected");
          }
        }}
        className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wallet.icon} alt="" className="h-5 w-5 rounded" />
        <span className="flex-1">{connecting ? `Connecting ${wallet.name}…` : wallet.name}</span>
      </button>
      {error && <p className="px-3 pb-2 text-xs text-destructive">{error}</p>}
    </li>
  );
}

function WalletMenu() {
  const { wallet, selectBurner, disconnect, exportBurner, ready, reconnecting, issue } = useWallet();
  const wallets = useWallets().filter(
    (w) =>
      w.features.includes("standard:connect") &&
      w.features.includes("solana:signTransaction") &&
      w.chains.some((c) => c.startsWith("solana:")),
  );
  const { data: balance } = useUsdcBalance(wallet?.address);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  if (!ready || reconnecting) return <div className="h-10 w-32 animate-pulse rounded-md bg-muted" aria-hidden />;

  return (
    <div ref={ref} className="relative">
      <Button
        variant={wallet ? "outline" : "primary"}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
      >
        {wallet ? (
          <>
            {wallet.kind === "burner" ? <Flame className="h-4 w-4" aria-hidden /> : <WalletIcon className="h-4 w-4" aria-hidden />}
            <span className="font-mono tabular-nums">{shortAddress(wallet.address)}</span>
            <span className="hidden text-muted-foreground sm:inline">{balance === undefined ? "…" : usd(balance)}</span>
          </>
        ) : (
          "Connect"
        )}
        <ChevronDown className="h-4 w-4" aria-hidden />
      </Button>

      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-border bg-card p-2 shadow-md">
          {wallet ? (
            <ul className="space-y-1">
              <li className="px-3 py-2">
                <p className="text-xs text-muted-foreground">{wallet.label}</p>
                <p className="break-all font-mono text-xs tabular-nums">{wallet.address}</p>
              </li>
              <li>
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    await navigator.clipboard.writeText(wallet.address);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
                  {copied ? "Copied" : "Copy address"}
                </button>
              </li>
              {wallet.kind === "burner" && (
                <li>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={async () => {
                      const secret = exportBurner();
                      if (secret) await navigator.clipboard.writeText(secret);
                    }}
                    className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <KeyRound className="h-4 w-4" aria-hidden />
                    Copy burner secret (devnet only)
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    disconnect();
                    setOpen(false);
                  }}
                  className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-destructive hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <LogOut className="h-4 w-4" aria-hidden />
                  Disconnect
                </button>
              </li>
            </ul>
          ) : (
            <ul className="space-y-1">
              {issue && (
                <li role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {issue}
                </li>
              )}
              <li>
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    await selectBurner();
                    setOpen(false);
                  }}
                  className="flex min-h-10 w-full items-start gap-3 rounded-md px-3 py-2 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Flame className="mt-0.5 h-4 w-4 text-warning" aria-hidden />
                  <span>
                    <span className="block text-sm font-medium">Use burner wallet</span>
                    <span className="block text-xs text-muted-foreground">
                      Instant, no install, no SOL needed. Keys stay in this browser.
                    </span>
                  </span>
                </button>
              </li>
              {wallets.length > 0 && <li className="px-3 pt-2 text-xs text-muted-foreground">Browser wallets</li>}
              {wallets.map((w) => (
                <WalletOption key={w.name} wallet={w} onDone={() => setOpen(false)} />
              ))}
              {wallets.length === 0 && (
                <li className="px-3 py-2 text-xs text-muted-foreground">No browser wallet detected. The burner wallet works without one.</li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function Header() {
  const pathname = usePathname();
  const { data: cfg } = useServiceConfig();
  const { issue, clearIssue } = useWallet();
  const links = (
    <>
      {NAV.map((n) => {
        const active = n.href === "/" ? pathname === "/" || pathname.startsWith("/market") : pathname.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 shrink-0 items-center rounded-md px-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {n.label}
          </Link>
        );
      })}
    </>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 md:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 rounded-md font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-primary text-primary-foreground" aria-hidden>
            <TrendingUp className="h-4 w-4" />
          </span>
          <span className="hidden sm:inline">Leverage Markets</span>
        </Link>
        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 md:flex">
          {links}
        </nav>
        <div className="flex-1 md:hidden" />
        {cfg && (
          <span className="hidden rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning lg:inline">
            {cfg.cluster} · test funds
          </span>
        )}
        <WalletMenu />
      </div>
      <nav aria-label="Main" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 md:hidden">
        {links}
      </nav>
      {issue && (
        <div role="alert" className="border-t border-border bg-destructive/10">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 text-sm text-destructive md:px-6">
            <span>{issue}</span>
            <button
              type="button"
              onClick={clearIssue}
              className="flex h-10 shrink-0 items-center rounded-md px-3 text-sm font-medium hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
