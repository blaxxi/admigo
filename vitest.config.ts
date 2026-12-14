import { defineConfig } from "vitest/config";
import { BROWSER_PARTS } from "./packages/ui/vitest.parts.ts";

const FIRST_BROWSER_GROUP = 2;

export default defineConfig({
  test: {
    projects: [
      "packages/{cli,core,mcp}",
      ...Object.keys(BROWSER_PARTS).map((name, index) => ({
        extends: "./packages/ui/vitest.config.ts",
        root: "./packages/ui",
        test: {
          name,
          exclude: Object.entries(BROWSER_PARTS).flatMap(([other, include]) =>
            other === name ? [] : include,
          ),
          sequence: { groupOrder: FIRST_BROWSER_GROUP + index },
        },
      })),
      "packages/ui/vitest.node.config.ts",
      "packages/ui/vitest.build.config.ts",
      "packages/ui/vitest.visual-lint.config.ts",
      { test: { name: "tooling", include: ["tooling/**/*.test.js"] } },
    ],
  },
});
