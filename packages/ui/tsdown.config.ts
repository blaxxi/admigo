import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { index: "src/index.ts", theme: "src/theme.ts", catalog: "src/catalog.ts" },
  format: "esm",
  platform: "neutral",
  tsconfig: "tsconfig.json",
  dts: { dtsOnly: true },
  clean: false,
});
