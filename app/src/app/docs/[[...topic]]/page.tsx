import Link from "next/link";
import { notFound } from "next/navigation";
import { Blocks, Inline } from "../blocks";
import { DocsOutline } from "../docs-outline";
import { DocsSearch } from "../docs-search";
import { loadFacts } from "../load-facts";
import { plain, sectionId } from "../model";
import { searchIndex, topics, topicUrl } from "../topics";

type Props = { params: Promise<{ topic?: string[] }> };

const EXPLORE = ["trading", "liquidation", "lifecycle", "liquidity"];

async function readTopic({ params }: Props) {
  const slug = ((await params).topic ?? []).join("/");
  return topics.find((t) => t.slug === slug) ?? notFound();
}

export async function generateMetadata(props: Props) {
  const topic = await readTopic(props);
  return { title: `${topic.label} · Leverage Markets Docs`, description: plain(topic.body(await loadFacts()).intro) };
}

export default async function DocsPage(props: Props) {
  const topic = await readTopic(props);
  const facts = await loadFacts();
  const body = topic.body(facts);
  const index = topics.indexOf(topic);
  const number = (i: number) => String(i + 1).padStart(2, "0");
  const navigation = [...new Set(topics.map((t) => t.group))].map((group) => <div key={group}>
    <p>{group}</p>
    {topics.map((t, i) => t.group === group && <Link key={t.label} href={topicUrl(t)} aria-current={topic === t ? "page" : undefined}><span>{number(i)}</span>{t.label}</Link>)}
  </div>);
  const explore = !index ? EXPLORE.map((slug) => topics.find((t) => t.slug === slug)!) : [];
  const outline = body.sections.map(({ title }) => ({ id: sectionId(title), title }));
  if (explore.length) outline.push({ id: "explore", title: "Explore the protocol" });
  return <div className="doc-grid">
    <nav aria-label="Documentation" className="doc-sidebar">{navigation}</nav>
    <main id="doc-content" className="doc-article">
      <details className="doc-mobile"><summary>Browse topics</summary><nav aria-label="Documentation topics">{navigation}</nav></details>
      <div className="doc-crumb"><Link href="/docs">Docs</Link> / §{number(index)}</div>
      <h1>{topic.title}</h1>
      <p className="doc-lead"><Inline text={body.intro} /></p>
      {body.sections.map((s) => <section key={s.title} id={sectionId(s.title)}><h2>{s.title}</h2><Blocks blocks={s.blocks} /></section>)}
      {explore.length > 0 && <section id="explore"><h2>Explore the protocol</h2><div className="doc-cards">{explore.map((t) => <Link key={t.slug} href={topicUrl(t)}><small>§{number(topics.indexOf(t))}</small><strong>{t.label}</strong><p>{plain(t.body(facts).intro)}</p></Link>)}</div></section>}
      <nav className="doc-pager" aria-label="Adjacent topics">{index > 0 && <Link href={topicUrl(topics[index - 1]!)}>← {topics[index - 1]!.label}</Link>}{index < topics.length - 1 && <Link className="doc-next" href={topicUrl(topics[index + 1]!)}>{topics[index + 1]!.label} →</Link>}</nav>
    </main>
    <aside className="doc-aside">
      <DocsSearch entries={searchIndex(facts)} />
      <DocsOutline key={topic.slug} sections={outline} />
    </aside>
  </div>;
}
