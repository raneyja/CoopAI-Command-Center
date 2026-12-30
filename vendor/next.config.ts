import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  experimental: {
    serverActions: {
      allowedOrigins: ["coopai-customers.apps.grok.bot"],
    },
  },
};

export default nextConfig;
