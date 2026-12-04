import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const COMMIT = /^[0-9a-f]{40}$/;

export function releaseOf(stamped: string, gitCommit = ""): string {
  const commit = stamped.trim();
  if (COMMIT.test(commit)) return commit;
  return COMMIT.test(gitCommit) ? gitCommit : "";
}

function release(): string {
  let stamped = "";
  try {
    stamped = readFileSync(path.join(process.cwd(), "..", "RELEASE"), "utf8");
  } catch {}
  return releaseOf(stamped, process.env.VERCEL_GIT_COMMIT_SHA);
}

const nextConfig: NextConfig = {
  transpilePackages: ["@solpred/sdk"],
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1"],
  env: { NEXT_PUBLIC_RELEASE: release() },
};

export default nextConfig;
