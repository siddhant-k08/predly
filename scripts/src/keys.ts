import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { getEnv } from "@solpred/common";

const env = getEnv();
for (const file of [env.operatorKeypair, env.sponsorKeypair, env.priceSignerKeypair]) {
  if (existsSync(file)) {
    console.log(`exists  ${file}`);
    continue;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  execFileSync("solana-keygen", ["new", "--no-bip39-passphrase", "--silent", "--outfile", file], { stdio: "inherit" });
  console.log(`created ${file}`);
}
for (const [name, file] of [["operator", env.operatorKeypair], ["sponsor", env.sponsorKeypair], ["price signer", env.priceSignerKeypair]]) {
  console.log(`${name}:`, execFileSync("solana-keygen", ["pubkey", file!]).toString().trim());
}
