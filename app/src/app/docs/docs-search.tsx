"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { topics, topicUrl } from "./topics";

export function DocsSearch() {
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
  const term = query.trim().toLowerCase();
  const results = topics.filter(t => [t.label, t.title, t.intro, ...t.sections.map(s => s.title + " " + s.body)].join(" ").toLowerCase().includes(term));
  return <>
    <button className="doc-search" onClick={open}><Search size={16} /> Search the docs <kbd>⌘K</kbd></button>
    <dialog ref={dialog} aria-label="Search documentation" className="doc-dialog">
      <div><input autoFocus aria-label="Search topics" placeholder="Search the docs…" value={query} onChange={e => setQuery(e.target.value)} /><button aria-label="Close search" onClick={() => dialog.current?.close()}><X size={18} /></button></div>
      {results.map(t => <Link href={topicUrl(t)} key={t.label} onClick={() => dialog.current?.close()}>{t.label}</Link>)}
      {!results.length && <p>No matching topics.</p>}
    </dialog>
  </>;
}
