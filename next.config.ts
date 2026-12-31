import type { NextConfig } from "next";
import { SERVER_ACTION_ALLOWED_ORIGINS } from "./lib/origin";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite"],
  experimental: {
    serverActions: {
      bodySizeLimit: "8mb",
      allowedOrigins: [...SERVER_ACTION_ALLOWED_ORIGINS],
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
