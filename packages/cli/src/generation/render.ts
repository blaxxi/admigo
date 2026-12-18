import { isRecord } from "@admigo/core/primitives";
import { readFile } from "node:fs/promises";
import { basename, join, isAbsolute, win32 } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { Options } from "prettier";
import { format, getSupportInfo } from "prettier";
import { resolveConfig, validateConfig } from "@admigo/core";
import { projectBrand, suggestedNavigation, suggestedOverrides } from "./suggest.js";
import type { RestAdapterOptions } from "@admigo/core/openapi";
import type { SourceAdapterOptions } from "../sources/adapters.js";
import type { ConfigOverrides, OperationDef } from "@admigo/core";
import type { Installation } from "../interview/state.js";
import type { Metadata } from "../sources/load.js";
import { runtimeMetadata } from "../config/load.js";
import { apiUrl, isOriginPath } from "../sources/network.js";
import { rangeOf, versions } from "../version.js";
import { appFiles, readTemplate } from "./runtime.js";
import { DEFAULT_LOOK, themeText, withColorScheme, withSignIn } from "../theme/look.js";
import type { Look } from "../theme/look.js";
import { faviconDisplay } from "../interview/favicons.js";
import { formattingFor, optionalText } from "../internal/files.js";
import type { Recipe } from "../sources/recipes/types.js";

export async function metadataText(generated: Metadata, options: Options = {}) {
  return format(
    await readTemplate("src/admin.generated.ts", {
      __ADMIGO_METADATA__: `${JSON.stringify(generated)} as const`,
    }),
    { ...options, parser: "typescript" },
  );
}

const PATH_SEPARATOR = ".";

type Resource = Metadata["resources"][number];
type Field = Resource["fields"][number];

function fieldPaths(fields: readonly Field[], prefix = ""): { path: string; name: string }[] {
  return fields.flatMap((field) => {
    const path = `${prefix}${field.name}`;
    const children = field.fields ?? field.items?.fields ?? [];
    return [{ path, name: field.name }, ...fieldPaths(children, `${path}${PATH_SEPARATOR}`)];
  });
}

function namedLike(name: string, sensitive: string): boolean {
  const lower = name.toLowerCase();
  return lower === sensitive || lower.endsWith(`_${sensitive}`);
}

function hiddenPaths(
  state: Installation,
  resource: Resource,
  resourceNames: ReadonlySet<string>,
): string[] {
  const identity = new Set([resource.idField, ...(resource.key ?? [])]);
  const hidden: string[] = [];
  for (const { path, name } of fieldPaths(resource.fields)) {
    if (hidden.some((parent) => path.startsWith(`${parent}${PATH_SEPARATOR}`))) continue;
    const match = state.sensitiveFields.some((raw) => {
      const sensitive = raw.toLowerCase();
      const [head, ...rest] = sensitive.split(PATH_SEPARATOR);
      if (rest.length > 0 && head !== undefined && resourceNames.has(head))
        return head === resource.name && rest.join(PATH_SEPARATOR) === path.toLowerCase();
      if (rest.length > 0) return sensitive === path.toLowerCase();
      return namedLike(name, sensitive) && !identity.has(path);
    });
    if (match) hidden.push(path);
  }
  return hidden;
}

export function sensitiveMatches(state: Installation, generated: Metadata): string[] {
  const names = new Set(generated.resources.map((resource) => resource.name));
  return generated.resources.flatMap((resource) =>
    hiddenPaths(state, resource, names).map((path) => `${resource.name}.${path}`),
  );
}

function checkedSuggestions(generated: Metadata, exclude: readonly string[] = []): ConfigOverrides {
  const suggested = suggestedOverrides(generated);
  const runtime = runtimeMetadata(generated);
  const resources: Record<string, unknown> = {};
  for (const [name, entry] of Object.entries(suggested.resources ?? {})) {
    if (!entry || exclude.includes(name)) continue;
    const { views: suggestedViews = [], ...structure } = entry;
    const views = suggestedViews.filter((view) => {
      const overrides = { resources: { [name]: { views: [{ ...view, isDefault: false }] } } };
      return (
        validateConfig(resolveConfig(runtime, overrides), { overrides }).filter((issue) =>
          issue.code.startsWith("view."),
        ).length === 0
      );
    });
    const kept = {
      ...structure,
      ...(views.length > 0 && {
        views: views.map((view, index) => ({ ...view, isDefault: index === 0 })),
      }),
    };
    if (Object.keys(kept).length > 0) resources[name] = kept;
  }
  return {
    ...(exclude.length && { exclude: [...exclude] }),
    ...(Object.keys(resources).length && { resources }),
  } as ConfigOverrides;
}

function movesMoney(operation: OperationDef | undefined): boolean {
  return (
    operation?.crud === undefined &&
    (operation?.body?.fields ?? []).some((field) => field.type === "money")
  );
}

export function safetyOverrides(state: Installation, generated: Metadata): ConfigOverrides {
  const names = new Set(generated.resources.map((resource) => resource.name));
  const resolved = resolveConfig(runtimeMetadata(generated), {});
  const operationOf = (id: string) => resolved.operations.find((operation) => operation.id === id);
  return {
    resources: Object.fromEntries(
      generated.resources.map((resource) => [
        resource.name,
        {
          hiddenFields: hiddenPaths(state, resource, names),
          ...(state.dangerousActions !== "confirm" && { operations: { delete: false } }),
        },
      ]),
    ),
    operations: Object.fromEntries(
      resolved.actions
        .filter((action) => action.destructive || movesMoney(operationOf(action.operationId)))
        .map((operation) => [
          operation.operationId,
          state.dangerousActions === "confirm"
            ? { confirm: { title: `Confirm ${operation.label}` } }
            : { hidden: true },
        ]),
    ),
  };
}

export function deletePolicy(state: Pick<Installation, "dangerousActions">): string {
  return state.dangerousActions === "confirm"
    ? 'Deletes: offered with a confirmation (dangerousActions: "confirm" in src/admin.config.ts).'
    : `Deletes: turned off on every resource (dangerousActions: "${state.dangerousActions}" in src/admin.config.ts); set it to "confirm" and run init --refresh to offer them.`;
}

export async function policyText(state: Installation, generated: Metadata, options: Options = {}) {
  return format(
    await readTemplate("src/admin.policy.ts", {
      __ADMIGO_POLICY__: JSON.stringify(safetyOverrides(state, generated)),
    }),
    { ...options, parser: "typescript" },
  );
}

const REGISTRY_KEY = /^\s*(?:@[\w.-]+:)?registry\s*=/;
const CREDENTIAL_KEY = /(?:_authToken|_auth|_password|username|email|certfile|keyfile)\s*=/i;

async function inheritedRegistries(projectRoot: string, warn?: (message: string) => void) {
  const npmrc = await optionalText(join(projectRoot, ".npmrc"));
  const lines = (npmrc ?? "").split(/\r?\n/);
  const registries = lines.filter((line) => REGISTRY_KEY.test(line)).map((line) => line.trim());
  const yarnrc = await optionalText(join(projectRoot, ".yarnrc.yml"));
  const yarn: unknown = yarnrc === undefined ? undefined : parseYaml(yarnrc);
  const yarnSettings: Record<string, unknown> = {};
  let credentials = lines.some((line) => CREDENTIAL_KEY.test(line));
  if (isRecord(yarn)) {
    if (typeof yarn.npmRegistryServer === "string")
      yarnSettings.npmRegistryServer = yarn.npmRegistryServer;
    if (isRecord(yarn.npmScopes)) {
      const scopes = Object.fromEntries(
        Object.entries(yarn.npmScopes).flatMap(([scope, settings]) =>
          isRecord(settings) && typeof settings.npmRegistryServer === "string"
            ? [[scope, { npmRegistryServer: settings.npmRegistryServer }]]
            : [],
        ),
      );
      if (Object.keys(scopes).length) yarnSettings.npmScopes = scopes;
    }
    credentials ||= /npmAuth(?:Token|Ident)/.test(yarnrc ?? "");
  }
  if (credentials)
    warn?.(
      "Copied the project's registry settings into the admin app but not its registry credentials; keep tokens in your user-level config.",
    );
  return {
    ...(registries.length && { npmrc: `${registries.join("\n")}\n` }),
    yarn: yarnSettings,
  };
}

async function yarnrcText(settings: Record<string, unknown>) {
  const template: unknown = parseYaml(await readTemplate("yarnrc.yml"));
  return stringifyYaml({ ...settings, ...(isRecord(template) ? template : {}) });
}

function proxyPrefix(state: Installation): string {
  const path = apiUrl(state.source.baseUrl, state.defaults.url).pathname.replace(/\/+$/, "");
  return path || "/api";
}

function proxiedByDefault(state: Installation): boolean {
  const api = apiUrl(state.source.baseUrl, state.defaults.url);
  return (
    state.auth === "cookie" &&
    api.pathname.replace(/\/+$/, "") !== "" &&
    api.origin !== new URL(state.defaults.url).origin
  );
}

export function backendSetting(state: Installation): string {
  const url = state.source.baseUrl;
  if (isOriginPath(url))
    return `Backend: ${url} on the admin's own origin; set VITE_API_URL in .env.local when the backend runs elsewhere.`;
  return proxiedByDefault(state)
    ? `Backend: the dev server forwards ${proxyPrefix(state)} to API_PROXY_TARGET in .env.development (${url}); change it there when the backend runs elsewhere.`
    : `Backend: ${url}; set VITE_API_URL in .env.local when the backend runs elsewhere.`;
}

function envExample(state: Installation): string {
  if (isOriginPath(state.source.baseUrl)) return `VITE_API_URL=${state.source.baseUrl}\n`;
  return [
    `VITE_API_URL=${state.source.baseUrl}`,
    "",
    "# Same-origin dev proxy: the dev server forwards API calls, so the backend needs no CORS",
    "# for the admin and cookie sessions stay first-party. Put both lines in .env.development.",
    `# VITE_API_URL=${proxyPrefix(state)}`,
    `# API_PROXY_TARGET=${state.source.baseUrl}`,
    "",
  ].join("\n");
}

function appPackage(
  openapi: boolean,
  spec: (name: string, version: string) => string,
  packageManager: string | undefined,
) {
  return {
    name: "admigo-admin",
    version: "0.0.0",
    private: true,
    type: "module",
    engines: { node: ">=24" },
    ...(packageManager && { packageManager }),
    scripts: {
      dev: "vite",
      build: "tsc --noEmit && vite build",
      typecheck: "tsc --noEmit",
      lint: "eslint --max-warnings 0 .",
      "format:check": "prettier --check .",
      validate: "admigo validate",
      ...(openapi && {
        generate: "orval && node scripts/clean-generated.mjs",
        "dev:mock": "vite --mode mock",
      }),
    },
    dependencies: Object.fromEntries(
      Object.entries({
        defu: "^6.1.4",
        "@admigo/core": spec("@admigo/core", versions.core),
        "@admigo/ui": spec("@admigo/ui", versions.ui),
        react: "^19.3.1",
        "react-dom": "^19.3.1",
        zod: "^4.6.7",
      }).sort(([left], [right]) => left.localeCompare(right)),
    ),
    devDependencies: Object.fromEntries(
      Object.entries({
        "@admigo/cli": spec("@admigo/cli", versions.cli),
        "@admigo/mcp": spec("@admigo/mcp", versions.cli),
        "@types/node": "^24",
        "@types/react": "^19.3.0",
        "@types/react-dom": "^19.3.0",
        "@vitejs/plugin-react": "^6.3.0",
        vite: "^8.3.7",
        typescript: "^6.0.3",
        eslint: "^10.14.0",
        "@eslint/js": "^10.0.1",
        "typescript-eslint": "^8.72.1",
        "eslint-config-prettier": "^10.1.8",
        globals: "^17.0.0",
        prettier: "^3.9.10",
        steiger: "^0.10.0",
        "@feature-sliced/steiger-plugin": "^0.8.2",
        ...(openapi && { orval: "^8.47.0", msw: "^3.0.4", "@faker-js/faker": "^10.0.0" }),
      }).sort(([left], [right]) => left.localeCompare(right)),
    ),
    ...(openapi && { msw: { workerDirectory: ["public"] } }),
  };
}

async function portablePrettier(
  projectRoot: string,
  warn: ((message: string) => void) | undefined,
) {
  const inherited = await formattingFor(join(projectRoot, "package.json"), {
    printWidth: 100,
    singleQuote: false,
    trailingComma: "all",
  });
  const supported = new Set((await getSupportInfo()).options.map((option) => option.name));
  const prettier = Object.fromEntries(
    Object.entries(inherited).filter(
      ([key, value]) =>
        supported.has(key) &&
        !["plugins", "parser", "filepath"].includes(key) &&
        !(typeof value === "string" && (isAbsolute(value) || win32.isAbsolute(value))),
    ),
  );
  if ("plugins" in inherited)
    warn?.(
      "Copied portable Prettier options; configure formatting plugins inside the app if needed.",
    );
  return prettier;
}

export async function renderApp(options: {
  state: Installation;
  generated: Metadata;
  projectRoot: string;
  directory: string;
  packageManager?: string;
  manager?: string;
  warn?: (message: string) => void;
  mapping?: RestAdapterOptions["mapping"];
  recipe?: Recipe;
  adapterOptions?: SourceAdapterOptions;
  look?: Look;
  exclude?: readonly string[];
  packages?: ReadonlyMap<string, string>;
}): Promise<Record<string, string>> {
  const spec = (name: string, version: string) => options.packages?.get(name) ?? rangeOf(version);
  const { state, generated, projectRoot } = options;
  const look = options.look ?? DEFAULT_LOOK;
  const openapi = state.source.kind === "openapi";
  const pkg = appPackage(openapi, spec, options.packageManager);
  const prettier = await portablePrettier(projectRoot, options.warn);
  const registries = await inheritedRegistries(projectRoot, options.warn);
  const found = await projectBrand(projectRoot);
  const ownLogo =
    found.logo?.endsWith(".svg") === true
      ? { [`public/${basename(found.logo)}`]: await readFile(found.logo, "utf8") }
      : {};
  const brandName = look.site?.brand.name ?? found.name;
  const logoUrl =
    look.site?.brand.logo ??
    (found.logo?.endsWith(".svg") === true ? `/${basename(found.logo)}` : undefined);
  const files: Record<string, string> = {
    "package.json": JSON.stringify(pkg),
    ...(registries.npmrc && { ".npmrc": registries.npmrc }),
    ...(options.manager === "yarn@berry" && { ".yarnrc.yml": await yarnrcText(registries.yarn) }),
    "index.html": withColorScheme(await readTemplate("index.html"), state.defaults.look),
    "tsconfig.json": JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        module: "ESNext",
        moduleResolution: "Bundler",
        jsx: "react-jsx",
        strict: true,
        noUncheckedIndexedAccess: true,
        skipLibCheck: true,
        noEmit: true,
        types: ["vite/client", "node"],
      },
      include: ["src", "vite.config.ts"],
    }),
    "vite.config.ts": await readTemplate("vite.config.ts"),
    "eslint.config.js": await readTemplate("eslint.template.js"),
    "steiger.config.ts": await readTemplate("steiger.config.ts"),
    ".prettierrc.json": JSON.stringify(prettier),
    ".prettierignore":
      "dist\nnode_modules\n.pnp.*\n.yarn\npublic/mockServiceWorker.js\nsrc/shared/api\nopenapi.json\nschema.graphql\nschema.json\n",
    ".gitignore": "node_modules\ndist\n.pnp.*\n.yarn/install-state.gz\n.env.local\n.env.*.local\n",
    ".env.example": envExample(state),
    ...(proxiedByDefault(state) && {
      ".env.development": `VITE_API_URL=${proxyPrefix(state)}\nAPI_PROXY_TARGET=${state.source.baseUrl}\n${
        options.recipe?.auth?.sessionRoutes?.length
          ? `API_PROXY_ROUTES=${options.recipe.auth.sessionRoutes.join(",")}\n`
          : ""
      }`,
    }),
    "src/admin.generated.ts": await metadataText(generated, prettier),
    "src/admin.policy.ts": await policyText(state, generated, prettier),
    "src/admin.config.ts": await readTemplate(
      state.source.kind === "postgrest" || state.source.kind === "graphql"
        ? `src/admin.config.${state.source.kind}.ts`
        : "src/admin.config.ts",
      {
        __ADMIGO_INSTALLATION__: JSON.stringify(state),
        __ADMIGO_OVERRIDES__: JSON.stringify(checkedSuggestions(generated, options.exclude)),
        __ADMIGO_MAPPING__: JSON.stringify(options.mapping ?? options.recipe?.mapping ?? "generic"),
        __ADMIGO_POSTGREST_OPTIONS__: JSON.stringify(options.adapterOptions ?? { resources: {} }),
        __ADMIGO_GRAPHQL_OPTIONS__: JSON.stringify(options.adapterOptions),
      },
    ),
    ...(openapi && {
      "scripts/clean-generated.mjs": await readTemplate("scripts/clean-generated.mjs"),
    }),
    ...(await appFiles(state, look.shell, generated, options.mapping, options.recipe?.auth)),
    ...(look.site?.brand.logo === undefined && ownLogo),
    ...Object.fromEntries(look.site?.files ?? []),
    "src/app/theme.css": (await themeText(undefined, look.choice, prettier)).text,
    ...(look.signIn && { [look.signIn.file]: look.signIn.source }),
  };
  const navigation = suggestedNavigation(generated);
  files["src/app/main.tsx"] = withSignIn(files["src/app/main.tsx"] ?? "", look.signIn)
    .replace(
      "__ADMIGO_BRAND__",
      () =>
        `{ name: ${JSON.stringify(brandName)}${logoUrl === undefined ? "" : `, logoUrl: ${JSON.stringify(logoUrl)}`} }`,
    )
    .replace(/\n\s*display=\{__ADMIGO_DISPLAY__\}/, () => {
      const display = {
        ...faviconDisplay(state.defaults.favicons),
        ...(navigation && { navigation }),
      };
      return Object.keys(display).length ? `\n      display={${JSON.stringify(display)}}` : "";
    })
    .replace(/\n\s*format=\{__ADMIGO_FORMAT__\}/, () =>
      state.defaults.format && state.defaults.format !== "browser"
        ? `\n      format={${JSON.stringify(state.defaults.format)}}`
        : "",
    );
  for (const [path, text] of Object.entries(files)) {
    if (/\.(?:[cm]?[jt]sx?|json|html|md)$/.test(path))
      files[path] = await format(text, { ...prettier, filepath: path });
  }
  return files;
}
