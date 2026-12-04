import { readFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./env";

export function releaseCommit(root = REPO_ROOT): string | null {
  try {
    const text = readFileSync(path.join(root, "RELEASE"), "utf8").trim();
    return /^[0-9a-f]{40}$/.test(text) ? text : null;
  } catch {
    return null;
  }
}
