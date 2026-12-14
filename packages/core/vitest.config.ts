import { defineConfig } from "vitest/config";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  define: { __ADMIGO_VERSION__: JSON.stringify(pkg.version) },
  test: { name: "core", include: ["test/**/*.test.ts"] },
});
