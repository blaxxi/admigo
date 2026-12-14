import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { index: "src/index.ts", bin: "src/bin.ts" },
  format: "esm",
  dts: true,
  platform: "node",
  clean: ["dist", "templates", "skills"],
  deps: { alwaysBundle: [/^@admigo\//], onlyBundle: [/^@admigo\//] },
  copy: [
    { from: "../cli/templates", to: "." },
    { from: "../cli/skills", to: "." },
    "../cli/dist/visual-lint.js",
  ],
  failOnWarn: true,
});
