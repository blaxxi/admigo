import { InstallerError } from "../../errors.js";
import { readFile, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createJiti } from "jiti";
import { glob } from "tinyglobby";
import { z } from "zod";
import { resolveConfig } from "@admigo/core";
import { builtinRecipe, builtinRecipes, recipeNames } from "./builtin.js";
export { recipeNames } from "./builtin.js";
import { isInside } from "../../internal/files.js";
import type { SourceResult } from "../load.js";
import type { Recipe } from "./types.js";
import { backendDependencies, exists } from "../../project/detect.js";

export const NO_API_HINT =
  "If the backend has no JSON API yet (server-rendered pages), add a thin admin API first: the admigo skill's backends reference has admin API recipes for Laravel, Express, FastAPI, Django and Rails, and a read-only PostgREST start.";
export const recipeSchema = z.union([
  z.enum(recipeNames),
  z.string().regex(/^(?:\.{1,2}[\\/]|[\\/]|[A-Za-z]:[\\/]).+\.[cm]?[jt]s$/),
]);

const recipeHint = `Available: ${recipeNames.join(", ")}, or an explicit module path such as ./my-recipe.ts. Export OpenAPI or use --source manual.`;

const recipeModuleSchema = z.object({
  name: z.string().min(1),
  patterns: z.array(z.string().min(1)).min(1).optional(),
  extract: z.custom<Recipe["extract"]>((value) => typeof value === "function").optional(),
  resourceHints: z
    .custom<Recipe["resourceHints"]>((value) => typeof value === "function")
    .optional(),
  dependencies: z.array(z.string()).optional(),
  graphqlDependencies: z.array(z.string()).optional(),
  mapping: z
    .custom<Recipe["mapping"]>(
      (value) => typeof value === "string" || (typeof value === "object" && value !== null),
    )
    .optional(),
  codeMapping: z.custom<Recipe["codeMapping"]>((value) => typeof value === "function").optional(),
  inferMapping: z.custom<Recipe["inferMapping"]>((value) => typeof value === "function").optional(),
  collection: z.enum(["array", "data"]).optional(),
  adminDirectory: z.string().min(1).optional(),
  auth: z
    .object({
      sessionPreset: z.string().optional(),
      sessionRoutes: z.array(z.string().startsWith("/")).optional(),
      disableGateway: z.boolean().optional(),
      csrf: z
        .object({ cookie: z.string(), header: z.string(), expiredStatus: z.number().optional() })
        .optional(),
    })
    .optional(),
  sourceHints: z.custom<Recipe["sourceHints"]>((value) => typeof value === "function").optional(),
  emptyHints: z.custom<Recipe["emptyHints"]>((value) => typeof value === "function").optional(),
});

export function hasRecipe(name?: string): name is (typeof recipeNames)[number] {
  return recipeNames.some((known) => known === name);
}

export async function loadRecipe(root: string, name?: string): Promise<Recipe> {
  const builtin = builtinRecipe(name);
  if (builtin) return builtin;
  if (name === undefined || !recipeSchema.safeParse(name).success)
    throw new InstallerError("unsupported_recipe", `No static recipe selected. ${recipeHint}`, {
      message: `No static recipe for ${name ?? "this backend"}. ${recipeHint}`,
    });
  const path = resolve(root, name);
  const real = await realpath(path).catch(() => path);
  if (!isInside(await realpath(root).catch(() => root), real))
    throw new InstallerError("invalid_path", "Recipe modules must be inside the project.");
  const jiti = createJiti(real, { moduleCache: false, fsCache: false });
  const module = await jiti.import(real, { default: true });
  const result = recipeModuleSchema.safeParse(module);
  if (!result.success)
    throw new Error(
      `Invalid recipe module ${name}: export a default Recipe with a name, and patterns with extract for code sources. ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`,
    );
  return result.data;
}

export async function readCode(
  root: string,
  baseUrl: string,
  selected?: Recipe | string,
  recipeRoot = root,
): Promise<SourceResult> {
  const recipe = typeof selected === "object" ? selected : await loadRecipe(recipeRoot, selected);
  const { patterns, extract } = recipe;
  if (patterns === undefined || extract === undefined)
    throw new InstallerError(
      "invalid_recipe",
      `Recipe ${recipe.name} has no patterns and extract, so it cannot read code. Add them, or use it with --source openapi, postgrest or graphql.`,
    );
  const paths = await glob(patterns, {
    cwd: root,
    ignore: ["**/node_modules/**", "**/vendor/**", "**/.venv/**", "**/.git/**", "**/test*/**"],
    followSymbolicLinks: false,
  });
  const files = await Promise.all(
    paths.sort().map(async (path) => ({ path, content: await readFile(join(root, path), "utf8") })),
  );
  const resources = extract(files);
  try {
    resolveConfig({
      version: 1,
      dataSource: { kind: "rest", baseUrl },
      resources: Array.isArray(resources)
        ? resources.map(({ source, ...resource }) => {
            if (source !== "code") throw new Error("Recipe resources must use code provenance");
            return resource;
          })
        : resources,
      operations: [],
    });
  } catch (cause) {
    throw new Error(
      `Invalid recipe output from ${recipe.name}: expected code resources matching the Recipe interface`,
      { cause },
    );
  }
  const warnings = [
    "Code inference is provisional: review route prefixes, identifiers, pagination, fields and validation. Writes stay disabled; dynamic routes and model expressions are not executed.",
  ];
  if (resources.length === 0) {
    warnings.push(
      `No resources were inferred by the ${recipe.name} recipe. Export a schema or add resources manually.`,
      `No JSON API was found. ${NO_API_HINT}`,
    );
    const dependencies = await backendDependencies(root);
    if (
      builtinRecipes.some((builtin) =>
        builtin.graphqlDependencies?.some((name) => dependencies.has(name)),
      ) ||
      (await exists(join(root, "schema.graphql")))
    )
      warnings.push(
        "This backend uses GraphQL; use --source graphql with an exported schema or endpoint when the @admigo/core GraphQL adapter is available.",
      );
    warnings.push(...(recipe.emptyHints?.(baseUrl) ?? []));
  }
  const mapping = recipe.codeMapping
    ? recipe.codeMapping(await backendDependencies(root))
    : recipe.mapping;
  return {
    ...(recipe.collection && { collection: recipe.collection }),
    ...(mapping !== undefined && { mapping }),
    generated: {
      version: 1,
      dataSource: { kind: "rest", baseUrl },
      resources,
      operations: [],
    },
    warnings,
  };
}
