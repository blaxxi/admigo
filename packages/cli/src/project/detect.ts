import { builtinRecipe, builtinRecipes } from "../sources/recipes/builtin.js";
import { access, readFile, readdir } from "node:fs/promises";
import { dirname, join, posix, resolve } from "node:path";
import { detect, getUserAgent } from "package-manager-detector/detect";
import { homedir } from "node:os";
import { parse as parseToml } from "smol-toml";
import { managers } from "./manager.js";
import type { Manager } from "./manager.js";
import { z } from "zod";

export interface Project {
  root: string;
  manager: Manager;
  packageManager?: string;
  layout: "workspace" | "monolith" | "split" | "single";
  directory: string;
  backend: string;
  framework?: string;
  graphql?: boolean;
}

export const projectSchema = z.object({
  root: z.string(),
  manager: z.enum(managers),
  packageManager: z.string().optional(),
  layout: z.enum(["workspace", "monolith", "split", "single"]),
  directory: z.string(),
  backend: z.string(),
  framework: z.string().optional(),
  graphql: z.boolean().optional(),
}) satisfies z.ZodType<Project>;

async function workspace(path: string) {
  const pkg = (await exists(join(path, "package.json")))
    ? await readJson(join(path, "package.json"))
    : {};
  const nx = (await exists(join(path, "nx.json"))) ? await readJson(join(path, "nx.json")) : {};
  return (
    Boolean(pkg.workspaces || nx.workspaceLayout || nx.projects) ||
    (await exists(join(path, "pnpm-workspace.yaml")))
  );
}

export async function backendDependencies(path: string): Promise<Set<string>> {
  const names = new Set<string>();
  for (const file of ["package.json", "composer.json"]) {
    if (!(await exists(join(path, file)))) continue;
    const manifest = await readJson(join(path, file));
    for (const group of ["dependencies", "devDependencies", "require", "require-dev"])
      for (const name of Object.keys((manifest[group] ?? {}) as object))
        names.add(name.toLowerCase());
  }
  if (await exists(join(path, "pyproject.toml"))) {
    const toml = parseToml(await readFile(join(path, "pyproject.toml"), "utf8"));
    const project = toml.project as { dependencies?: string[] } | undefined;
    for (const dependency of project?.dependencies ??
      (Array.isArray(toml.dependencies) ? (toml.dependencies as string[]) : []))
      names.add(dependency.split(/[\s[<>=!~;]/)[0]!.toLowerCase());
    const tool = toml.tool as { poetry?: { dependencies?: object } } | undefined;
    for (const name of Object.keys(tool?.poetry?.dependencies ?? {})) names.add(name.toLowerCase());
  }
  if (await exists(join(path, "requirements.txt")))
    for (const line of (await readFile(join(path, "requirements.txt"), "utf8")).split(/\r?\n/)) {
      const name = line.trim().match(/^([\w.-]+)(?:[\s[<>=!~;]|$)/)?.[1];
      if (name) names.add(name.toLowerCase());
    }
  return names;
}

async function framework(path: string, dependencies: Set<string>): Promise<string | undefined> {
  const recipe = builtinRecipes.find((recipe) =>
    recipe.dependencies?.some((name) => dependencies.has(name)),
  );
  if (recipe) return recipe.name;
  for (const [dependency, name] of [
    ["django", "django"],
    ["@nestjs/core", "nestjs"],
    ["express", "express"],
  ])
    if (dependencies.has(dependency!)) return name;
  if (await exists(join(path, "Gemfile")))
    if (/^\s*gem\s+["']rails["']/m.test(await readFile(join(path, "Gemfile"), "utf8")))
      return "rails";
  if (await exists(join(path, "go.mod"))) return "go";
  return undefined;
}

export async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export async function readJson(path: string): Promise<Record<string, unknown>> {
  const value: unknown = JSON.parse(await readFile(path, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`Expected an object in ${path}`);
  return value as Record<string, unknown>;
}

const BACKEND_MANIFESTS = [
  "composer.json",
  "pyproject.toml",
  "requirements.txt",
  "Gemfile",
  "go.mod",
];

async function hasManifest(path: string) {
  return (await Promise.all(BACKEND_MANIFESTS.map((file) => exists(join(path, file))))).some(
    Boolean,
  );
}

async function backendFolder(root: string): Promise<string> {
  if (await hasManifest(root)) return root;
  const children = (await readdir(root, { withFileTypes: true }).catch(() => []))
    .filter(
      (entry) =>
        entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules",
    )
    .map((entry) => entry.name)
    .sort((a, b) => Number(/back|api|server/i.test(b)) - Number(/back|api|server/i.test(a)));
  for (const child of children) if (await hasManifest(join(root, child))) return join(root, child);
  return root;
}

async function freeDirectory(root: string, proposed: string): Promise<string> {
  const taken = async (candidate: string) => {
    const path = join(root, candidate);
    if (await exists(join(path, "src/admin.config.ts"))) return false;
    const entries = await readdir(path).catch(() => []);
    return entries.length > 0;
  };
  if (!(await taken(proposed))) return proposed;
  const parent = posix.dirname(proposed);
  const base = posix.join(parent, `admigo-${posix.basename(proposed)}`);
  for (let index = 1; ; index += 1) {
    const candidate = index === 1 ? base : `${base}-${index}`;
    if (!(await taken(candidate))) return candidate;
  }
}

export async function detectProject(
  cwd: string,
  userAgent: string | null = getUserAgent(),
): Promise<Project> {
  const start = resolve(cwd);
  let root: string;
  let nearest: string | undefined;
  for (let path = start; ; path = dirname(path)) {
    if (path === homedir() && path !== start) {
      root = nearest ?? start;
      break;
    }
    if (await workspace(path)) {
      root = path;
      break;
    }
    if (
      !nearest &&
      (
        await Promise.all(
          [
            "package.json",
            "composer.json",
            "pyproject.toml",
            "requirements.txt",
            "Gemfile",
            "go.mod",
          ].map((file) => exists(join(path, file))),
        )
      ).some(Boolean)
    )
      nearest = path;
    if (
      !nearest &&
      (((await exists(join(path, "frontend"))) && (await exists(join(path, "backend")))) ||
        ((await exists(join(path, "client"))) && (await exists(join(path, "server")))) ||
        ((await exists(join(path, "front"))) && (await exists(join(path, "back")))))
    )
      nearest = path;
    if ((await exists(join(path, ".git"))) || dirname(path) === path) {
      root = nearest ?? start;
      break;
    }
  }
  const isWorkspace = await workspace(root);
  const frontend = (await exists(join(root, "frontend")))
    ? "frontend"
    : (await exists(join(root, "front")))
      ? "front"
      : (await exists(join(root, "client")))
        ? "client"
        : undefined;
  const back = (await exists(join(root, "backend")))
    ? "backend"
    : (await exists(join(root, "back")))
      ? "back"
      : (await exists(join(root, "server")))
        ? "server"
        : undefined;
  const backend = back ? join(root, back) : await backendFolder(root);
  const childBackend = !back && backend !== root;
  const dependencies = await backendDependencies(backend);
  const kind = await framework(backend, dependencies);
  const graphql =
    builtinRecipes.some((recipe) =>
      recipe.graphqlDependencies?.some((name) => dependencies.has(name)),
    ) || (await exists(join(backend, "schema.graphql")));
  const monolith = (
    await Promise.all(
      ["composer.json", "pyproject.toml", "requirements.txt", "Gemfile", "go.mod"].map((file) =>
        exists(join(backend, file)),
      ),
    )
  ).some(Boolean);
  const layout = isWorkspace
    ? "workspace"
    : frontend && (back || childBackend)
      ? "split"
      : monolith
        ? "monolith"
        : "single";
  const managerRoot = frontend && !isWorkspace ? join(root, frontend) : root;
  const detected = await detect({
    cwd: managerRoot,
    strategies: ["packageManager-field", "lockfile", "devEngines-field"],
    stopDir: root,
  });
  const agent = detected?.agent ?? userAgent ?? "npm";
  if (!managers.includes(agent as Manager))
    throw new Error(`Unsupported package manager: ${agent}`);
  const pkg = (await exists(join(managerRoot, "package.json")))
    ? await readJson(join(managerRoot, "package.json"))
    : {};
  const adminDirectory = builtinRecipe(kind)?.adminDirectory;
  return {
    root,
    manager: agent as Manager,
    layout,
    backend,
    graphql,
    ...(typeof pkg.packageManager === "string" && { packageManager: pkg.packageManager }),
    ...(kind && { framework: kind }),
    directory: await freeDirectory(
      root,
      isWorkspace
        ? "apps/admin"
        : frontend && back
          ? `${frontend}/admin`
          : adminDirectory && !childBackend
            ? adminDirectory
            : "admin",
    ),
  };
}
