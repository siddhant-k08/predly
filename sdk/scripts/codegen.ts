import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rootNodeFromAnchor, type AnchorIdl } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { createFromRoot } from "codama";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(here, "..");
const idlPath = path.resolve(pkgDir, "../target/idl/vault.json");

function stripComments(dir: string): void {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) {
      stripComments(file);
      continue;
    }
    if (!file.endsWith(".ts")) continue;
    const out = readFileSync(file, "utf8")
      .replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*\n/gm, "")
      .replace(/^[ \t]*\/\/.*\n/gm, "")
      .replace(/;[ \t]*\/\/ \d+$/gm, ";")
      .replace(/^\n+/, "");
    writeFileSync(file, out);
  }
}

const idl = JSON.parse(readFileSync(idlPath, "utf8")) as AnchorIdl;
const codama = createFromRoot(rootNodeFromAnchor(idl));

await codama.accept(
  renderVisitor(pkgDir, {
    syncPackageJson: false,
    deleteFolderBeforeRendering: true,
  }),
);
stripComments(path.join(pkgDir, "src/generated"));

mkdirSync(path.join(pkgDir, "src/idl"), { recursive: true });
copyFileSync(idlPath, path.join(pkgDir, "src/idl/vault.json"));
console.log("Generated sdk/src/generated from", path.relative(process.cwd(), idlPath));
