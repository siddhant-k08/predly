import { DataRightsNotice } from "@/components/data-rights-notice";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
import { PRICE_URL } from "@/lib/api";
import "./globals.css";
import { Providers } from "./providers";

const sans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "Leverage Markets: leveraged trading on live prediction markets (Solana)",
  description:
    "Open leveraged positions on live prediction-market outcomes. An LP pool takes the other side. Devnet test funds only.",
};

export const viewport: Viewport = {
  themeColor: "#0d0e10",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh font-sans">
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
            </p>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
