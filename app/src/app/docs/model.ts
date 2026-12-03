export type Figure = "architecture" | "lifecycle";

export type Block =
  | { kind: "p"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "list"; items: string[]; ordered?: boolean }
  | { kind: "table"; head: string[]; rows: string[][]; align?: ("l" | "r")[]; caption?: string }
  | { kind: "math"; lines: string[] }
  | { kind: "code"; code: string; label?: string }
  | { kind: "note"; text: string }
  | { kind: "figure"; name: Figure };

export type Section = { title: string; blocks: Block[] };
export type TopicBody = { intro: string; sections: Section[] };

export const p = (text: string): Block => ({ kind: "p", text });
export const h3 = (text: string): Block => ({ kind: "h3", text });
export const ul = (...items: string[]): Block => ({ kind: "list", items });
export const ol = (...items: string[]): Block => ({ kind: "list", items, ordered: true });
export const table = (head: string[], rows: string[][], opts: { align?: ("l" | "r")[]; caption?: string } = {}): Block => ({ kind: "table", head, rows, ...opts });
export const math = (...lines: string[]): Block => ({ kind: "math", lines });
export const code = (code: string, label?: string): Block => ({ kind: "code", code, label });
export const note = (text: string): Block => ({ kind: "note", text });
export const figure = (name: Figure): Block => ({ kind: "figure", name });

export const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)\s]+\))/g;

export function plain(text: string): string {
  return text.replace(INLINE, (m) => {
    if (m.startsWith("`")) return m.slice(1, -1);
    if (m.startsWith("**")) return m.slice(2, -2);
    return plain(m.slice(1, m.indexOf("](")));
  });
}

export function blockText(b: Block): string {
  switch (b.kind) {
    case "p":
    case "h3":
    case "note":
      return plain(b.text);
    case "list":
      return b.items.map(plain).join(" ");
    case "table":
      return [b.caption ?? "", ...b.head, ...b.rows.flat()].map(plain).join(" ");
    case "math":
      return b.lines.join(" ");
    case "code":
      return b.label ?? "";
    case "figure":
      return "";
  }
}

export const sectionId = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
