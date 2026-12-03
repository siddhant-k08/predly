import { api } from "./content/api";
import { architecture } from "./content/architecture";
import { lifecycle } from "./content/lifecycle";
import { liquidation } from "./content/liquidation";
import { liquidity } from "./content/liquidity";
import { overview } from "./content/overview";
import { pricing } from "./content/pricing";
import { program } from "./content/program";
import { trading } from "./content/trading";
import type { Facts } from "./facts";
import { blockText, plain, sectionId, type TopicBody } from "./model";

export type Topic = { slug: string; group: string; label: string; title: string; body: (f: Facts) => TopicBody };

export const topics: Topic[] = [
  { slug: "", group: "Get started", label: "Overview", title: "Leveraged prediction markets", body: overview },
  { slug: "architecture", group: "Get started", label: "Architecture", title: "System architecture", body: architecture },
  { slug: "trading", group: "Protocol", label: "Trading & fees", title: "Trading and fees", body: trading },
  { slug: "pricing", group: "Protocol", label: "Oracle & pricing", title: "Oracle and execution prices", body: pricing },
  { slug: "liquidation", group: "Protocol", label: "Margin & liquidation", title: "Margin and liquidation", body: liquidation },
  { slug: "lifecycle", group: "Protocol", label: "Market lifecycle", title: "Market lifecycle", body: lifecycle },
  { slug: "liquidity", group: "Protocol", label: "Liquidity pool", title: "Providing liquidity", body: liquidity },
  { slug: "api", group: "Build", label: "API reference", title: "HTTP API", body: api },
  { slug: "program", group: "Build", label: "Program reference", title: "Vault program", body: program },
];

export const topicUrl = (t: Pick<Topic, "slug">) => (t.slug ? `/docs/${t.slug}` : "/docs");

export type SearchEntry = { href: string; topic: string; title: string; text: string };

export function searchIndex(f: Facts): SearchEntry[] {
  return topics.flatMap((t) => {
    const body = t.body(f);
    const url = topicUrl(t);
    const entries: SearchEntry[] = [{ href: url, topic: t.label, title: t.title, text: plain(body.intro) }];
    for (const s of body.sections) {
      let current: SearchEntry = { href: `${url}#${sectionId(s.title)}`, topic: t.label, title: s.title, text: "" };
      entries.push(current);
      for (const b of s.blocks) {
        if (b.kind === "h3") {
          current = { href: `${url}#${sectionId(plain(b.text))}`, topic: t.label, title: `${s.title}: ${plain(b.text)}`, text: "" };
          entries.push(current);
        } else {
          current.text = `${current.text} ${blockText(b)}`.trim();
        }
      }
    }
    return entries;
  });
}
