"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";
import { DataRightsNotice } from "@/components/data-rights-notice";
import { Header } from "@/components/header";
import { Providers } from "./providers";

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
    </Providers>
  );
}
