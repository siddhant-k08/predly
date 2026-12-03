"use client";

import { CheckCircle2, Clock, ExternalLink, X, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { explorerTx, TxUnconfirmedError } from "@/lib/api";
import { cn } from "@/lib/format";

type Toast = { id: number; kind: "success" | "error" | "info"; title: string; body?: string; signature?: string };

export const PENDING_TOAST: Omit<Toast, "id"> = {
  kind: "info",
  title: "Waiting for confirmation",
  body: "The network hasn't confirmed it yet. This can take up to a minute.",
};

export function txErrorToast(e: unknown, title: string): Omit<Toast, "id"> {
  if (e instanceof TxUnconfirmedError) return { kind: "info", title: "Not confirmed yet", body: e.message, signature: e.signature };
  return { kind: "error", title, body: e instanceof Error ? e.message : "Transaction failed" };
}

const ToastContext = createContext<{ push: (t: Omit<Toast, "id">) => void } | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast outside ToastProvider");
  return ctx.push;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = Date.now() + Math.random();
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), t.kind === "success" ? 6_000 : 9_000);
    },
    [dismiss],
  );
  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex items-start gap-3 rounded-md border border-l-2 border-border-strong bg-card p-3 shadow-2xl shadow-black/40",
              t.kind === "error" ? "border-l-destructive" : t.kind === "info" ? "border-l-warning" : "border-l-yes",
            )}
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-yes" aria-hidden />
            ) : t.kind === "info" ? (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{t.title}</p>
              {t.body && <p className="mt-0.5 break-words text-xs text-muted-foreground">{t.body}</p>}
              {t.signature && (
                <a
                  href={explorerTx(t.signature)}
                  target="_blank"
                  rel="noreferrer"
                  className="link mt-1 inline-flex items-center gap-1 text-xs"
                >
                  View transaction <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="-m-1 rounded p-2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
