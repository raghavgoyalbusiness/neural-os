import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite ships WASM and pg uses native Node APIs; keep both out of the bundle.
  devIndicators: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg", "unpdf"],
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
