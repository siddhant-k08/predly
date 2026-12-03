import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@solpred/sdk"],
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
