"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SearchEntry } from "./topics";

const LIMIT = 12;

function snippet(text: string, word: string): string {
  const at = text.toLowerCase().indexOf(word);
  if (at < 0) return text.slice(0, 110);
  const start = Math.max(0, at - 40);
  return `${start > 0 ? "…" : ""}${text.slice(start, start + 120)}${start + 120 < text.length ? "…" : ""}`;
}

export function DocsSearch({ entries }: { entries: SearchEntry[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  function open() {
    setQuery("");
    dialog.current?.showModal();
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = useMemo(() => {
    if (!words.length) return entries.filter((e) => !e.href.includes("#"));
    const scored = entries.flatMap((e) => {
      const title = e.title.toLowerCase();
      const all = `${title} ${e.topic.toLowerCase()} ${e.text.toLowerCase()}`;
      if (!words.every((w) => all.includes(w))) return [];
      return [{ e, score: words.filter((w) => title.includes(w)).length }];
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, LIMIT).map((s) => s.e);
  }, [entries, words.join(" ")]);
  return <>
    <button type="button" className="doc-search" onClick={open}><Search size={16} aria-hidden /> Search the docs <kbd>⌘K</kbd></button>
    <dialog ref={dialog} aria-label="Search documentation" className="doc-dialog">
      <div><input autoFocus aria-label="Search the docs" placeholder="Search the docs…" value={query} onChange={(e) => setQuery(e.target.value)} /><button type="button" aria-label="Close search" onClick={() => dialog.current?.close()}><X size={18} /></button></div>
      {results.map((r) => <Link href={r.href} key={r.href} onClick={() => dialog.current?.close()}>
        <small>{r.topic}</small>
        <strong>{r.title}</strong>
        {words.length > 0 && r.text && <span>{snippet(r.text, words[0]!)}</span>}
      </Link>)}
      {!results.length && <p>Nothing matches “{query.trim()}”.</p>}
    </dialog>
  </>;
}
