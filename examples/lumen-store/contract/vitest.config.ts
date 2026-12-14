import { defineConfig } from "vitest/config";

const CONTRACT_TIMEOUT_MS = 30_000;
const SERVER_WAIT_TIMEOUT_MS = 90_000;

export default defineConfig({
  test: {
    name: "lumen-store-contract",
    include: ["test/**/*.test.ts"],
    testTimeout: CONTRACT_TIMEOUT_MS,
    hookTimeout: SERVER_WAIT_TIMEOUT_MS,
    fileParallelism: false,
  },
});
