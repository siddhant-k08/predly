"use client";

import Link from "next/link";
import { buttonClass, Card, EmptyState, PageHeader } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="space-y-6">
      <PageHeader title="Page not found" />
      <Card>
        <EmptyState
          title="Nothing lives at this address"
          body="The link may be mistyped, or the page may have moved. Every market, open or settled, is on the markets page."
          action={
            <div className="flex flex-wrap gap-2">
              <Link href="/market" className={buttonClass()}>
                Browse markets
              </Link>
              <Link href="/" className={buttonClass({ variant: "secondary" })}>
                Home
              </Link>
            </div>
          }
        />
      </Card>
    </div>
  );
}
