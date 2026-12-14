import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "cli-e2e",
    include: ["test/**/*.e2e.ts"],
    testTimeout: 900000,
    hookTimeout: 120000,
    fileParallelism: false,
  },
});
