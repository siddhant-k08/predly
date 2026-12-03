import Link from "next/link";
import type { ReactNode } from "react";
import { ArchitectureDiagram } from "./architecture-diagram";
import { LifecycleFigure } from "./lifecycle-figure";
import { INLINE, plain, sectionId, type Block } from "./model";

export function Inline({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index;
    const t = m[0];
    if (at > last) out.push(text.slice(last, at));
    if (t.startsWith("`")) out.push(<code key={at}>{t.slice(1, -1)}</code>);
    else if (t.startsWith("**")) out.push(<strong key={at}>{t.slice(2, -2)}</strong>);
    else {
      const split = t.indexOf("](");
      const label = <Inline text={t.slice(1, split)} />;
      const href = t.slice(split + 2, -1);
      out.push(
        href.startsWith("/") ? <Link key={at} href={href}>{label}</Link>
          : href.startsWith("#") ? <a key={at} href={href}>{label}</a>
          : <a key={at} href={href} target="_blank" rel="noreferrer">{label}</a>,
      );
    }
    last = at + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

function View({ b }: { b: Block }) {
  switch (b.kind) {
    case "p":
      return <p><Inline text={b.text} /></p>;
    case "h3":
      return <h3 id={sectionId(plain(b.text))}><Inline text={b.text} /></h3>;
    case "list": {
      const items = b.items.map((t, i) => <li key={i}><Inline text={t} /></li>);
      return b.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case "table":
      return <div className="doc-table" role="region" tabIndex={0} aria-label={b.caption ?? b.head.join(", ")}>
        <table>
          {b.caption && <caption><Inline text={b.caption} /></caption>}
          <thead><tr>{b.head.map((h, i) => <th key={i} scope="col" data-align={b.align?.[i]}><Inline text={h} /></th>)}</tr></thead>
          <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} data-align={b.align?.[j]}><Inline text={c} /></td>)}</tr>)}</tbody>
        </table>
      </div>;
    case "math":
      return <pre className="doc-math">{b.lines.join("\n")}</pre>;
    case "code":
      return <figure className="doc-code">
        {b.label && <figcaption><Inline text={b.label} /></figcaption>}
        <pre><code>{b.code}</code></pre>
      </figure>;
    case "note":
      return <p className="doc-note"><Inline text={b.text} /></p>;
    case "figure":
      return b.name === "architecture" ? <ArchitectureDiagram /> : <LifecycleFigure />;
  }
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((b, i) => <View key={i} b={b} />)}</>;
}
