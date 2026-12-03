import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { Header } from "@/components/header";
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f9fb" },
    { media: "(prefers-color-scheme: dark)", color: "#16181f" },
  ],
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
          <main id="main" className="mx-auto max-w-6xl px-4 py-6 md:px-6 md:py-8">
            {children}
          </main>
          <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-muted-foreground md:px-6">
            Test USDC with no value, minted by the program&apos;s faucet. Prices are read live from the source order book
            and co-signed by the operator; every signed price is published at the price service&apos;s /signed-prices.
          </footer>
        </Providers>
      </body>
    </html>
  );
}
