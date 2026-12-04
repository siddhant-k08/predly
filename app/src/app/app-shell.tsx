"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";
import { DataRightsNotice } from "@/components/data-rights-notice";
import { Header } from "@/components/header";
import { PRICE_URL } from "@/lib/api";
import { Providers } from "./providers";

const RELEASE = process.env.NEXT_PUBLIC_RELEASE ?? "";

export function AppShell({ children }: { children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  if (segment === "docs") return children;
  return (
    <Providers>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Header />
      <DataRightsNotice />
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8">
        {children}
      </main>
      <footer className="mx-auto max-w-6xl px-4 md:px-6">
        <p className="border-t border-border py-6 text-xs text-subtle">
          Devnet test funds only: devnet test USDC has no value. While trading is open, prices come from the source&apos;s live
          order book and every trade carries a quote signed by a dedicated price key. Signed quotes are public at{" "}
          <a href={`${PRICE_URL}/signed-prices`} target="_blank" rel="noreferrer" className="link whitespace-nowrap font-mono">
            /signed-prices
          </a>
          .
          {RELEASE && (
            <>
              {" "}This build is release{" "}
              <a
                href={`https://github.com/akashbiswas0/solana-predictions-perps/commit/${RELEASE}`}
                target="_blank"
                rel="noreferrer"
                className="link whitespace-nowrap font-mono"
              >
                {RELEASE.slice(0, 7)}
              </a>
              .
            </>
          )}
        </p>
      </footer>
    </Providers>
  );
}
