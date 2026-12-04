import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

function release(): string {
  try {
    const text = readFileSync(path.join(process.cwd(), "..", "RELEASE"), "utf8").trim();
    return /^[0-9a-f]{40}$/.test(text) ? text : "";
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  transpilePackages: ["@solpred/sdk"],
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1"],
  env: { NEXT_PUBLIC_RELEASE: release() },
};

export default nextConfig;
