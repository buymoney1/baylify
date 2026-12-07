/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emit a self-contained server bundle. Liara sets this automatically for
  // Next apps; setting it here too keeps behaviour identical when the platform
  // merges its own "standalone" tweak into this file.
  output: "standalone",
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
};

module.exports = nextConfig;
