// Prisma client generation on `npm install`.
//
// Why this script exists: CI/Docker builds (e.g. Liara) commonly run
// `npm install` in a layer where only package.json/manifests are present, so
// `prisma/schema.prisma` is not on disk yet. A plain `prisma generate` there
// fails the install. The real generation happens in `npm run build`
// (`prisma generate && next build`) once the full source is available.
//
// Locally (schema present) this generates immediately so `npm run dev` works
// out of the box. Errors are never fatal so installs can't be blocked by it.

import { existsSync } from "node:fs";
import { execSync } from "node:child_process";

const schema = "prisma/schema.prisma";

if (!existsSync(schema)) {
  console.log("[postinstall] prisma/schema.prisma not found yet; skipping generate (will run at build).");
  process.exit(0);
}

try {
  execSync("prisma generate", { stdio: "inherit" });
} catch (error) {
  console.warn(
    "[postinstall] prisma generate skipped:",
    error instanceof Error ? error.message : error,
  );
  // Intentionally not fatal — build step will retry with the full source tree.
}
