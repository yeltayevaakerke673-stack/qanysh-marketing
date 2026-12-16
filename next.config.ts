import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@resvg/resvg-js", "sharp", "pg"],
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
  poweredByHeader: false,
  // Fonts are read from disk by the creative renderer; include them in serverless bundles.
  outputFileTracingIncludes: { "/**": ["./assets/fonts/**"] },
};

export default nextConfig;
