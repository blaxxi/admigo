import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: { bin: "src/bin.ts", run: "src/run.ts", operations: "src/operations.ts" },
    format: "esm",
    dts: true,
    platform: "node",
    clean: true,
    deps: {
      alwaysBundle: [/^@admigo\//],
      onlyBundle: [/^@admigo\//],
      dts: { alwaysBundle: [/^@admigo\/ui\//] },
    },
    failOnWarn: true,
  },
  {
    entry: { "visual-lint": "../ui/visual-lint/in-page/index.ts" },
    format: "iife",
    platform: "browser",
    clean: false,
    dts: false,
    outputOptions: { entryFileNames: "[name].js" },
  },
]);
