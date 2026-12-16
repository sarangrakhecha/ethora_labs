import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export", // static export for Cloudflare Pages
  images: { unoptimized: true },
  trailingSlash: true,
  // Set by `next upgrade --agent=security` (16.4.4 -> 16.5.2).
  experimental: { agentUpgrade: "security" },
};

export default nextConfig;
