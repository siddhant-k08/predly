"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { PendingTxWatcher } from "@/components/pending-tx-watcher";
import { ToastProvider } from "@/components/toast";
import { WalletProvider } from "@/components/wallet";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 1_000 },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <WalletProvider>
        <ToastProvider>
          <PendingTxWatcher />
          {children}
        </ToastProvider>
      </WalletProvider>
    </QueryClientProvider>
  );
}
