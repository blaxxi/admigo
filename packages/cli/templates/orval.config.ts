import { defineConfig } from "orval";
import { mockValues } from "./scripts/mock-values";
export default defineConfig({
  admigoTypes: {
    input: {
      target: "./openapi.json",
      override: { transformer: "./scripts/binary-responses.ts" },
    },
    output: {
      target: "./src/shared/api/admin.ts",
      schemas: "./src/shared/api/models",
      client: "fetch",
      mode: "split",
      mock: true,
      override: { header: false, mock: { ...mockValues, useExamples: true } },
    },
  },
  admigoZod: {
    input: {
      target: "./openapi.json",
      override: { transformer: "./scripts/binary-responses.ts" },
    },
    output: {
      target: "./src/shared/api/schemas.ts",
      client: "zod",
      override: { header: false },
    },
  },
});
