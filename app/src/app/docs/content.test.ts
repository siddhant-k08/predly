import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getVaultErrorMessage, type VaultError } from "@solpred/sdk";
import idl from "@solpred/sdk/idl/vault.json";
import snapshot from "./config-snapshot.json";
import { asFacts, SNAPSHOT } from "./facts";
import { plain, sectionId, type Block } from "./model";
import { searchIndex, topics, topicUrl } from "./topics";

const appDir = path.join(import.meta.dirname, "..");
const routes = new Set(readdirSync(appDir).filter((d) => statSync(path.join(appDir, d)).isDirectory() && !d.startsWith("[") && !d.startsWith("_")).map((d) => `/${d}`));

function texts(b: Block): string[] {
  switch (b.kind) {
    case "p":
    case "h3":
    case "note":
      return [b.text];
    case "list":
      return b.items;
    case "table":
      return [b.caption ?? "", ...b.head, ...b.rows.flat()];
    case "code":
      return [b.label ?? ""];
    default:
      return [];
  }
}

const anchors = new Map(topics.map((t) => {
  const body = t.body(SNAPSHOT);
  const ids = body.sections.flatMap((s) => [sectionId(s.title), ...s.blocks.flatMap((b) => (b.kind === "h3" ? [sectionId(plain(b.text))] : []))]);
  return [topicUrl(t), ids] as const;
}));

test("every topic renders from the captured config and has unique anchors", () => {
  for (const [url, ids] of anchors) {
    assert.ok(ids.length > 0, url);
    assert.equal(new Set(ids).size, ids.length, `duplicate anchors on ${url}: ${ids.join(", ")}`);
  }
});

test("every link in the docs points at a page and anchor that exist", () => {
  const seen: string[] = [];
  for (const t of topics) {
    for (const s of t.body(SNAPSHOT).sections) {
      for (const text of s.blocks.flatMap(texts)) {
        for (const [, href] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
          if (!href!.startsWith("/") && !href!.startsWith("#")) {
            assert.match(href!, /^https:\/\//, `${topicUrl(t)} links to ${href}`);
            continue;
          }
          seen.push(href!);
          const [page, hash] = href!.startsWith("#") ? [topicUrl(t), href!.slice(1)] : href!.split("#");
          if (page!.startsWith("/docs")) {
            assert.ok(anchors.has(page!), `${topicUrl(t)} links to a missing topic ${page}`);
            if (hash) assert.ok(anchors.get(page!)!.includes(hash), `${topicUrl(t)} links to a missing anchor ${href}`);
          } else {
            assert.ok(routes.has(page!), `${topicUrl(t)} links to a missing app page ${page}`);
          }
        }
      }
    }
  }
  assert.ok(seen.length > 10, "the docs cross-link their topics");
});

test("every search result points at a page and anchor that exist", () => {
  for (const e of searchIndex(SNAPSHOT)) {
    const [page, hash] = e.href.split("#");
    assert.ok(anchors.has(page!), e.href);
    if (hash) assert.ok(anchors.get(page!)!.includes(hash), e.href);
    assert.ok(e.title.length > 0 && e.topic.length > 0, e.href);
  }
});

test("live config is used only when it has every field the docs read", () => {
  assert.deepEqual(asFacts(snapshot, 1)?.cfg, snapshot);
  const { minMargin: _gone, ...params } = snapshot.params;
  assert.equal(asFacts({ ...snapshot, params }, 1), null);
  assert.equal(asFacts({ ...snapshot, params: { ...snapshot.params, maxLeverageBps: "40000" } }, 1), null);
  assert.equal(asFacts("not json", 1), null);
});

test("the error table shows the program's own messages, in production builds too", () => {
  const before = process.env.NODE_ENV;
  Object.assign(process.env, { NODE_ENV: "production" });
  try {
    const program = topics.find((t) => t.slug === "program")!.body(SNAPSHOT);
    const errors = program.sections.find((s) => s.title === "Errors")!.blocks.find((b) => b.kind === "table");
    assert.ok(errors && errors.kind === "table" && errors.rows.length >= 15);
    const codes = errors.rows.map((r) => Number(r[0]));
    assert.deepEqual(codes, [...codes].sort((a, b) => a - b), "sorted by code");
    for (const [code, message] of errors.rows) {
      assert.ok(Number(code) >= 6000 && Number(code) <= 6058, `${code} is one of the deployed program's errors`);
      assert.doesNotMatch(message!, /not available/);
    }
    Object.assign(process.env, { NODE_ENV: "test" });
    for (const [code, message] of errors.rows) assert.equal(message, getVaultErrorMessage(Number(code) as VaultError), `${code} matches the SDK`);
  } finally {
    if (before === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else Object.assign(process.env, { NODE_ENV: before });
  }
});

test("the program reference covers every instruction and event the deployed program has", () => {
  const page = topics.find((t) => t.slug === "program")!.body(SNAPSHOT);
  const text = page.sections.flatMap((s) => s.blocks.flatMap(texts)).join("\n");
  const missing = [...idl.instructions.map((i) => i.name), ...idl.events.map((e) => e.name)].filter((name) => !text.includes(`\`${name}\``));
  assert.deepEqual(missing, []);
});
