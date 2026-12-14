import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "cli",
    testTimeout: 120_000,
    include: ["test/**/*.test.ts"],
    env: { npm_config_user_agent: "" },
  },
});
