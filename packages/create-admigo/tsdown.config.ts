import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { bin: "src/bin.ts" },
  format: "esm",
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
