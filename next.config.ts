import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server for the Docker image (see Dockerfile).
  output: "standalone",
  poweredByHeader: false,
  // src/proxy.ts removes trailing slashes itself, so old WooCommerce links (/product/x/)
  // reach their new page in one redirect instead of two.
  skipTrailingSlashRedirect: true,
  // Native renderer for print files: loaded from node_modules at runtime, not bundled.
  // Sentry's server SDK resolves its own files at runtime, so it must not be bundled either.
  serverExternalPackages: ["@resvg/resvg-js", "sharp", "@sentry/nextjs", "@sentry/server-runtime-injection"],
  images: {
    // No on-the-fly optimisation: sharp runs only in the import script and upload job,
    // never per request (CLAUDE.md section 2). Those jobs write ready-made WebP sizes to R2.
    unoptimized: true,
  },
  cacheComponents: true,
  // Title, description and canonical go in <head> for every visitor, not streamed into
  // the body: crawlers and link previews that don't run JavaScript read only the head.
  // Production builds only: `next dev` (16.4) reports a false "no static shell" error with it.
  ...(process.env.NODE_ENV === "production" ? { htmlLimitedBots: /.*/ } : {}),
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
