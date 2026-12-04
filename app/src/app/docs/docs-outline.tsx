"use client";

import { useEffect, useRef, useState } from "react";

export function DocsOutline({ sections }: { sections: { id: string; title: string }[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const targets = sections.map(({ id }) => document.getElementById(id)).filter((el) => el !== null);
    if (!targets.length) return;
    let frame = 0;

    function update() {
      frame = 0;
      const last = targets[targets.length - 1]!;
      if (window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        setActive(last.id);
        return;
      }
      let current = targets[0]!;
      for (const target of targets) {
        // Allow for the 24px scroll margin used by native fragment navigation.
        if (target.getBoundingClientRect().top > 32) break;
        current = target;
      }
      setActive(current.id);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const observer = new ResizeObserver(schedule);
    for (const target of targets) observer.observe(target);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [sections]);

  useEffect(() => {
    const container = list.current;
    const link = container?.querySelector('[aria-current="location"]');
    if (!container || !link || container.scrollHeight <= container.clientHeight) return;
    const bounds = container.getBoundingClientRect();
    const item = link.getBoundingClientRect();
    if (item.bottom > bounds.bottom) container.scrollTop += item.bottom - bounds.bottom;
    else if (item.top < bounds.top) container.scrollTop += item.top - bounds.top;
  }, [active]);

  return <nav aria-label="On this page">
    <p>On this page</p>
    <div ref={list} className="doc-outline-links">
      {sections.map(({ id, title }) => <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}>{title}</a>)}
    </div>
  </nav>;
}
