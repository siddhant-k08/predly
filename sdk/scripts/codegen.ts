import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rootNodeFromAnchor, type AnchorIdl } from "@codama/nodes-from-anchor";
import { renderVisitor } from "@codama/renderers-js";
import { createFromRoot } from "codama";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgDir = path.resolve(here, "..");
const idlPath = path.resolve(pkgDir, "../target/idl/vault.json");

const idl = JSON.parse(readFileSync(idlPath, "utf8")) as AnchorIdl;
const codama = createFromRoot(rootNodeFromAnchor(idl));

codama.accept(
  renderVisitor(pkgDir, {
    syncPackageJson: false,
    deleteFolderBeforeRendering: true,
  }),
);

mkdirSync(path.join(pkgDir, "src/idl"), { recursive: true });
copyFileSync(idlPath, path.join(pkgDir, "src/idl/vault.json"));
console.log("Generated sdk/src/generated from", path.relative(process.cwd(), idlPath));
