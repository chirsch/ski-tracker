import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  transpilePackages: ["@ski/core"],
  // The split view started at /beta before it became the home page.
  async redirects() {
    return [
      { source: "/beta", destination: "/", permanent: false },
      { source: "/beta/:slug", destination: "/m/:slug", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        // Browsers check for a new worker on each visit; don't let a CDN hold an old one.
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
        ],
      },
    ];
  },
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
