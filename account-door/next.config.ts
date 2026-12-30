import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: path.join(__dirname),
  serverExternalPackages: ["@electric-sql/pglite", "pg", "better-auth"],
  experimental: {
    serverActions: {
      allowedOrigins: ["*.apps.grok.bot"],
    },
  },
};

export default nextConfig;
