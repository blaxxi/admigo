import { defineConfig } from "tsdown";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "adapter/index": "src/adapter/index.ts",
    "openapi/index": "src/openapi/index.ts",
    "postgrest/index": "src/postgrest/index.ts",
    "graphql/index": "src/graphql/index.ts",
    "testing/index": "src/testing/index.ts",
    "primitives/index": "src/primitives/index.ts",
  },
  format: "esm",
  dts: true,
  clean: true,
  platform: "neutral",
  define: { __ADMIGO_VERSION__: JSON.stringify(pkg.version) },
});
