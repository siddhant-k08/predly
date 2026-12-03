"use client";

import { Moon, Sun } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

export function DocsFrame({ initiallyDark, children }: { initiallyDark: boolean; children: ReactNode }) {
  const [dark, setDark] = useState(initiallyDark);
  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.cookie = `docs-theme=${next ? "dark" : "light"}; Path=/docs; Max-Age=31536000; SameSite=Lax`;
  }

  return <div className="docs" data-theme={dark ? "dark" : "light"}>
    <a href="#doc-content" className="sr-only focus:not-sr-only">Skip to content</a>
    <div className="doc-network">Solana devnet · Test funds only</div>
    <header className="doc-header">
      <Link href="/" className="doc-brand">Leverage<span>Markets</span></Link>
      <Link href="/docs">Docs</Link>
      <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode"
        title={dark ? "Switch to light mode" : "Switch to dark mode"} className="doc-theme" onClick={toggleTheme}>
        {dark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
      <Link href="/market" className="doc-launch">Open markets ↗</Link>
    </header>
    {children}
  </div>;
}
