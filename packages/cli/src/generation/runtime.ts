import { readFile } from "node:fs/promises";
import type { Installation } from "../interview/state.js";
import type { Metadata } from "../sources/load.js";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import { authConfig } from "./auth.js";
import { layoutText, shellKind } from "../theme/look.js";
import type { Recipe } from "../sources/recipes/types.js";

export async function readTemplate(path: string, values: Record<string, string> = {}) {
  const text = await readFile(new URL(`../templates/${path}`, import.meta.url), "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return readFile(new URL(`../../templates/${path}`, import.meta.url), "utf8");
    },
  );
  return Object.entries(values).reduce(
    (result, [token, value]) => result.replaceAll(token, () => value),
    text,
  );
}

export async function appFiles(
  state: Installation,
  shell: string = "sidebar",
  generated: Pick<Metadata, "resources" | "operations"> = { resources: [], operations: [] },
  mapping?: RestAdapterOptions["mapping"],
  auth?: Recipe["auth"],
): Promise<Record<string, string>> {
  const kind = state.source.kind;
  const adapter =
    kind === "postgrest"
      ? "createPostgrestAdapter"
      : kind === "graphql"
        ? "createGraphqlAdapter"
        : "createRestAdapter";
  const module = kind === "postgrest" || kind === "graphql" ? kind : "openapi";
  const openapi = kind === "openapi";
  return {
    "src/app/admin.ts": await readTemplate("src/app/admin.ts", {
      createRestAdapter: adapter,
      "@admigo/core/openapi": `@admigo/core/${module}`,
    }),
    "src/app/dev-request.ts": await readTemplate("src/app/dev-request.ts"),
    "src/app/strict-csp.ts": await readTemplate("src/app/strict-csp.ts"),
    "src/app/auth.ts": await readTemplate(
      state.auth === "custom"
        ? "src/app/auth.required.ts"
        : state.auth === "oidc"
          ? "src/app/auth.oidc.ts"
          : "src/app/auth.ts",
      { "__ADMIGO_AUTH_CONFIG__(baseUrl, devFetch)": authConfig(state, generated, mapping, auth) },
    ),
    "src/app/main.tsx": await readTemplate("src/app/main.tsx", {
      "await __ADMIGO_START_MOCKS__();": openapi
        ? await readTemplate("src/app/start-mocks.ts")
        : "",
    }),
    "src/app/layout.tsx": await layoutText(shellKind(shell), state.defaults.look),
    ...(openapi && {
      "src/shared/api/index.ts": await readTemplate("src/shared/api/index.ts"),
      "src/app/mocks.ts": await readTemplate("src/app/mocks.ts"),
    }),
    "README.md": await readTemplate("README.md", {
      "<!-- ADMIGO_OPENAPI_README -->": openapi
        ? "Run the generate script for Orval types, Zod schemas and MSW handlers. Run dev:mock for offline data. The CLI initializes the MSW worker after installation."
        : "",
    }),
  };
}
