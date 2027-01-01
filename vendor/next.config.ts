import type { NextConfig } from "next";
import { SERVER_ACTION_ALLOWED_ORIGINS } from "./lib/origin";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  experimental: {
    serverActions: {
      allowedOrigins: [...SERVER_ACTION_ALLOWED_ORIGINS],
    },
  },
};

export default nextConfig;
