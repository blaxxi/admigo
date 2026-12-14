import fsd from "@feature-sliced/steiger-plugin";
import { defineConfig } from "steiger";

export default defineConfig([
  ...fsd.configs.recommended,
  { files: ["./src/shared/ui/**"], rules: { "fsd/public-api": "off" } },
  { files: ["./src/app/providers/**"], rules: { "fsd/segments-by-purpose": "off" } },
  {
    files: [
      "./src/features/filter-list/**",
      "./src/features/search-global/**",
      "./src/features/switch-appearance/**",
      "./src/widgets/resource-table/**",
    ],
    rules: { "fsd/insignificant-slice": "off" },
  },
]);
