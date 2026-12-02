import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (see Dockerfile).
  output: "standalone",
  poweredByHeader: false,
  // Native renderer for print files: loaded from node_modules at runtime, not bundled.
  serverExternalPackages: ["@resvg/resvg-js", "sharp"],
  images: {
    // No on-the-fly optimisation: sharp runs only in the import script and upload job,
    // never per request (CLAUDE.md section 2). Those jobs write ready-made WebP sizes to R2.
    unoptimized: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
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
