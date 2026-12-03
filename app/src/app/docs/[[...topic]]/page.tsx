import Link from "next/link";
import { notFound } from "next/navigation";
import { DocsSearch } from "../docs-search";
import { sectionId, topics, topicUrl } from "../topics";
import "../docs.css";

type Props = { params: Promise<{ topic?: string[] }> };

async function readTopic({ params }: Props) {
  const slug = ((await params).topic ?? []).join("/");
  return topics.find(t => t.slug === slug) ?? notFound();
}

export async function generateMetadata(props: Props) {
  const topic = await readTopic(props);
  return { title: `${topic.label} · Leverage Markets Docs`, description: topic.intro };
}

export default async function DocsPage(props: Props) {
  const topic = await readTopic(props);
  const index = topics.indexOf(topic);
  const number = (i: number) => String(i + 1).padStart(2, "0");
  const navigation = [...new Set(topics.map(t => t.group))].map(group => <div key={group}>
    <p>{group}</p>
    {topics.map((t, i) => t.group === group && <Link key={t.label} href={topicUrl(t)} aria-current={topic === t ? "page" : undefined}><span>{number(i)}</span>{t.label}</Link>)}
  </div>);
  return <div className="docs">
    <a href="#doc-content" className="sr-only focus:not-sr-only">Skip to content</a>
    <div className="doc-network">Solana devnet · Test funds only</div>
    <header className="doc-header"><Link href="/" className="doc-brand">Leverage<span>Markets</span></Link><Link href="/docs">Docs</Link><Link href="/market" className="doc-launch">Open markets ↗</Link></header>
    <div className="doc-grid">
      <nav aria-label="Documentation" className="doc-sidebar">{navigation}</nav>
      <main id="doc-content" className="doc-article">
        <details className="doc-mobile"><summary>Browse topics</summary><nav aria-label="Documentation topics">{navigation}</nav></details>
        <div className="doc-crumb"><Link href="/docs">Docs</Link> / §{number(index)}</div>
        <h1>{topic.title}</h1><p className="doc-lead">{topic.intro}</p>
        {topic.sections.map(s => <section key={s.title} id={sectionId(s.title)}><h2>{s.title}</h2><p>{s.body}</p></section>)}
        {!index && <section id="explore"><h2>Explore the protocol</h2><div className="doc-cards">{topics.slice(1, 5).map((t, i) => <Link key={t.slug} href={topicUrl(t)}><small>§{number(i + 1)}</small><strong>{t.label}</strong><p>{t.intro}</p></Link>)}</div></section>}
        <nav className="doc-pager" aria-label="Adjacent topics">{index > 0 && <Link href={topicUrl(topics[index - 1]!)}>← {topics[index - 1]!.label}</Link>}{index < topics.length - 1 && <Link className="doc-next" href={topicUrl(topics[index + 1]!)}>{topics[index + 1]!.label} →</Link>}</nav>
      </main>
      <aside className="doc-aside"><DocsSearch /><nav aria-label="On this page"><p>On this page</p>{topic.sections.map(s => <a key={s.title} href={`#${sectionId(s.title)}`}>{s.title}</a>)}{!index && <a href="#explore">Explore the protocol</a>}</nav></aside>
    </div>
  </div>;
}
