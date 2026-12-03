"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { followPendingTx, TxUnconfirmedError } from "@/lib/api";
import { activeTx, forgetPending, pendingTxs, TX_LABELS } from "@/lib/pending-tx";
import { txErrorToast, useToast } from "./toast";

const RECHECK_MS = 30_000;
const checking = new Set<string>();

export function PendingTxWatcher() {
  const toast = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    const refresh = () => {
      for (const key of ["positions", "positionHistory", "balance", "pool", "poolHistory", "markets", "market"]) void qc.invalidateQueries({ queryKey: [key] });
    };
    const follow = async (txId: string, path: string, signed?: string) => {
      const label = TX_LABELS[path] ?? "A transaction";
      try {
        const signature = await followPendingTx(txId, signed);
        forgetPending(txId);
        toast({ kind: "success", title: `${label} went through`, body: "It was confirmed while the page reloaded.", signature });
        refresh();
      } catch (e) {
        if (e instanceof TxUnconfirmedError && !e.lost) return;
        forgetPending(txId);
        toast(txErrorToast(e, `${label} did not go through`));
        refresh();
      }
    };
    const check = () => {
      for (const p of pendingTxs()) {
        if (activeTx.has(p.txId) || checking.has(p.txId)) continue;
        checking.add(p.txId);
        void follow(p.txId, p.path, p.signed).finally(() => checking.delete(p.txId));
      }
    };
    check();
    const timer = setInterval(check, RECHECK_MS);
    return () => clearInterval(timer);
  }, [toast, qc]);

  return null;
}
