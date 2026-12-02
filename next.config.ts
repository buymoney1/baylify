import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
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
  typescript: {
    // ⚠️ خطاهای TypeScript در build نادیده گرفته می‌شوند
    ignoreBuildErrors: true,
  },
  eslint: {
    // اختیاری: خطاهای ESLint هم در build نادیده گرفته شوند
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
