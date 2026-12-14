import { join, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { glob } from "tinyglobby";
import { InstallerError } from "../../errors.js";
import { backendDependencies, exists } from "../../project/detect.js";
import type { Project } from "../../project/detect.js";
import type { Prompter } from "../../interview/run.js";
import type { Installation } from "../../interview/state.js";
import type { ReadPermission } from "../../sources/load.js";
import { hasRecipe, loadRecipe, NO_API_HINT } from "../../sources/recipes/load.js";
import { builtinRecipes } from "../../sources/recipes/builtin.js";
import type { Recipe } from "../../sources/recipes/types.js";
import { answers, checkedUrl, isLocalUrl, isOriginPath } from "../../sources/network.js";
import type { InitIO, InitOptions } from "../init.js";

export const isRemote = (input: string): boolean => /^https?:\/\//.test(input);

export function sourceInput(cwd: string, input: string): string {
  return isRemote(input) ? input : resolve(cwd, input);
}

export function sourceRootOf(directory: string, appDirectory: string): string {
  return resolve(
    directory,
    ...appDirectory
      .split("/")
      .filter((part) => part !== ".")
      .map(() => ".."),
  );
}

export async function proposedSource(
  project: Project,
  log: (text: string) => void,
): Promise<Installation["source"]> {
  const baseUrl = "http://localhost:8000";
  const specs = await glob(
    [
      "{,docs/,public/,openapi/,storage/api-docs/}{openapi,swagger,api-docs}*.{json,yaml,yml}",
      "{,docs/,public/,openapi/,storage/api-docs/}*admin*.{json,yaml,yml}",
    ],
    { cwd: project.backend, onlyFiles: true },
  );
  const schemas = [];
  for (const spec of specs.sort())
    if (
      /["']?(?:openapi|swagger)["']?\s*:/.test(await readFile(join(project.backend, spec), "utf8"))
    )
      schemas.push(spec);
  const ranked = schemas.sort(
    (a, b) =>
      Number(/admin/i.test(b)) - Number(/admin/i.test(a)) ||
      a.split("/").length - b.split("/").length ||
      a.localeCompare(b),
  );
  if (ranked.length > 1)
    log(
      `Several OpenAPI schemas found: ${ranked.join(", ")}. Using ${ranked[0]}; pass --input to choose another.`,
    );
  if (ranked[0]) return { kind: "openapi", input: join(project.backend, ranked[0]), baseUrl };
  const dependencies = await backendDependencies(project.backend);
  for (const recipe of builtinRecipes)
    for (const hint of recipe.sourceHints?.(dependencies) ?? []) log(hint);
  if (project.graphql) {
    log(
      "GraphQL backend detected. Use --source graphql with schema.graphql or a consented introspection endpoint; REST code recipes cannot describe this API.",
    );
    return {
      kind: "graphql",
      input: (await exists(join(project.backend, "schema.graphql")))
        ? join(project.backend, "schema.graphql")
        : `${baseUrl}/graphql`,
      baseUrl,
    };
  }
  if (hasRecipe(project.framework))
    return { kind: "code", recipe: project.framework, input: project.backend, baseUrl };
  if (project.framework) {
    const labels: Record<string, string> = {
      rails: "Rails",
      go: "Go",
      django: "Django",
      express: "Express",
      nestjs: "NestJS",
    };
    log(
      `No static recipe for ${labels[project.framework] ?? project.framework}; export OpenAPI or use probe. Using manual configuration. ${NO_API_HINT}`,
    );
  }
  return { kind: "manual", baseUrl };
}

export async function selectedRecipe(
  options: InitOptions,
  io: InitIO,
  cwd: string,
  root: string,
): Promise<Recipe | undefined> {
  if (options.refresh || options.recipe === undefined) return undefined;
  if (!hasRecipe(options.recipe))
    await io.checkSource?.(
      {
        kind: options.source ?? "code",
        recipe: options.recipe,
        baseUrl: options.baseUrl ?? "http://localhost:8000",
        ...(options.input && { input: sourceInput(cwd, options.input) }),
      },
      root,
    );
  return loadRecipe(root, options.recipe);
}

export function doubledBase(
  baseUrl: string,
  resources: readonly { readonly path: string }[],
): string | undefined {
  if (!isOriginPath(baseUrl)) return undefined;
  const base = baseUrl.replace(/\/+$/, "");
  const [first] = resources;
  if (base === "" || first === undefined) return undefined;
  if (!resources.every(({ path }) => path === base || path.startsWith(`${base}/`)))
    return undefined;
  return `Every API path already starts with ${base}, so requests go to ${base}${first.path}; pass --base-url / when the schema's paths name the full path.`;
}

export async function localBackend(
  url: string,
  permission: ReadPermission,
  ask: Prompter | undefined,
  log: (message: string) => void,
): Promise<string | undefined> {
  const api = new URL(url);
  if (api.port || !isLocalUrl(api)) return undefined;
  if (!ask) {
    log(
      `Confirm the backend URL: the schema's server ${url} names no port; pass --base-url <local backend URL> when the backend runs elsewhere.`,
    );
    return undefined;
  }
  const answered = permission.allowRead
    ? await answers(url, permission).catch((error: unknown) => {
        if (error instanceof InstallerError) return undefined;
        throw error;
      })
    : undefined;
  if (answered) return undefined;
  const suggestion = new URL(api);
  suggestion.port = "8000";
  const answer = (
    answered === false
      ? await ask.text(
          `No backend answered at ${url}. Local backend URL`,
          suggestion.href.replace(/\/$/, ""),
        )
      : await ask.text(`Local backend URL (the schema's server ${url} names no port)`, url)
  ).trim();
  if (!answer || answer === url) return undefined;
  checkedUrl(answer);
  return answer;
}
