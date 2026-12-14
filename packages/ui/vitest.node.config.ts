import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";
import { BUILD_TESTS } from "./vitest.build.config.js";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      name: "ui-node",
      include: ["test/**/*.test.ts"],
      exclude: [...configDefaults.exclude, ...BUILD_TESTS],
    },
  }),
);
