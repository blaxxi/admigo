import js from "@eslint/js";
import ts from "typescript-eslint";
import globals from "globals";
import prettier from "eslint-config-prettier";

export default [
  {
    ignores: [
      "dist/**",
      "public/**",
      ".pnp.*",
      ".yarn/**",
      "src/shared/api/**",
      "src/admin.generated.ts",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  prettier,
];
