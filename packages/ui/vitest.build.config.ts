import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

export const BUILD_TESTS = ["test/build.test.ts", "test/api-report.test.ts"];

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: { name: "ui-build", include: BUILD_TESTS, sequence: { groupOrder: 1 } },
  }),
);
