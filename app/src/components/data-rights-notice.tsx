"use client";

import { useServiceConfig } from "@/lib/hooks";

export function DataRightsNotice() {
  const { data: cfg } = useServiceConfig();
  const rights = cfg?.dataRights;
  if (!rights?.paused || !rights.reason) return null;
  return (
    <div role="status" className="border-b border-warning/40 bg-warning-soft">
      <p className="mx-auto max-w-6xl px-4 py-2.5 text-sm md:px-6">
        <span className="font-medium text-foreground">Trading is paused.</span> <span className="text-muted-foreground">{rights.reason}</span>
      </p>
    </div>
  );
}
