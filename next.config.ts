import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { FONT_TRACE_INCLUDES } from "./src/lib/font-trace-includes";

const withNextIntl = createNextIntlPlugin("./src/i18n.ts");

const isVercel = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  experimental: {
    // Product photos POST through src/proxy.ts, which buffers the body.
    // The default 10MB cap would truncate a file the UI still accepts (20MB).
    proxyClientMaxBodySize: "22mb",
  },
  // standalone output for Docker self-hosting; default output for Vercel
  ...(!isVercel && { output: "standalone" }),
  outputFileTracingIncludes: FONT_TRACE_INCLUDES,
  // native pg packages only needed for direct TCP connections (local dev / Docker)
  serverExternalPackages: [
    "@tensorflow/tfjs",
    "@tensorflow/tfjs-backend-cpu",
    "@tensorflow/tfjs-converter",
    "@tensorflow/tfjs-core",
    ...(!isVercel ? ["@prisma/adapter-pg", "pg", "pg-connection-string", "pgpass"] as const : []),
  ],
  turbopack: {
    root: __dirname,
  },
  async redirects() {
    return [
      { source: "/aup", destination: "/acceptable-use", permanent: true },
    ];
  },
};

export default withNextIntl(nextConfig);
