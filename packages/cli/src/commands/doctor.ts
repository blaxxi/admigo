import { readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { createJiti } from "jiti";
import { validateConfig } from "@admigo/core";
import {
  adapterFor,
  appDirectory,
  loadConfig,
  parseInstallation,
  runtimeMetadata,
  savedReadPermission,
} from "../config/load.js";
import type { LoadedConfig } from "../config/load.js";
import { InstallerError } from "../errors.js";
import type { Installation } from "../interview/state.js";
import { detectProject, exists, readJson } from "../project/detect.js";
import { customizationReport } from "../checks/customization.js";
import { apiUrl, assertRead } from "../sources/network.js";
import { loadSource } from "../sources/load.js";
import type { Metadata, ReadPermission } from "../sources/load.js";
import { versions } from "../version.js";
import { THEME_PRESETS } from "@admigo/ui/theme";
import { checkTheme, contrastLines, readChoice } from "../theme/look.js";
import { MAIN_FILE, THEME_FILE } from "./theme.js";
import { describeFavicons } from "../interview/favicons.js";
import { describeFormat } from "../interview/format.js";
import { deletePolicy } from "../generation/render.js";
import { compareVersions, registryVersion } from "./upgrade.js";
import type { Manager } from "../project/manager.js";
import { optionalText } from "../internal/files.js";

async function installedVersion(directory: string, name: string): Promise<string | undefined> {
  const jiti = createJiti(join(directory, "package.json"));
  try {
    for (let path = dirname(fileURLToPath(jiti.esmResolve(name))); ; path = dirname(path)) {
      if (await exists(join(path, "package.json"))) {
        const pkg = await readJson(join(path, "package.json"));
        if (pkg.name === name && typeof pkg.version === "string") return pkg.version;
      }
      if (dirname(path) === path) return undefined;
    }
  } catch {
    return undefined;
  }
}

const LOCAL_IMPORT = /\bfrom\s+["'](\.{1,2}\/[^"']+)["']/g;
const SOURCE_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js"];
const CONFIG_FILE = "src/admin.config.ts";

async function entrySource(directory: string): Promise<string | undefined> {
  const path = join(directory, MAIN_FILE);
  const main = await optionalText(path);
  if (main === undefined) return undefined;
  const answers = join(directory, CONFIG_FILE);
  const imported = await Promise.all(
    [...main.matchAll(LOCAL_IMPORT)].map(async ([, specifier = ""]) => {
      const base = join(dirname(path), specifier);
      for (const candidate of [base, ...SOURCE_EXTENSIONS.map((extension) => base + extension)]) {
        if (candidate === answers) return "";
        const text = /\.[cm]?[jt]sx?$/.test(candidate) ? await optionalText(candidate) : undefined;
        if (text !== undefined) return text;
      }
      return "";
    }),
  );
  return [main, ...imported].join("\n");
}

const ENV_FILES = [".env", ".env.local", ".env.development", ".env.development.local"];

interface DevProxy {
  readonly prefix: string;
  readonly target: string;
}

async function envValues(directory: string) {
  const values: { file: string; env: Record<string, string | undefined> }[] = [];
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter(
      (file) => file.isFile() && /^\.env(?:\..+)?$/.test(file.name) && file.name !== ".env.example",
    )
    .map((file) => file.name)
    .sort((a, b) => (ENV_FILES.indexOf(a) + 1 || 99) - (ENV_FILES.indexOf(b) + 1 || 99));
  for (const file of files)
    values.push({ file, env: parseEnv(await readFile(join(directory, file), "utf8")) });
  return values;
}

async function devProxy(directory: string, baseUrl: URL): Promise<DevProxy | undefined> {
  const merged: Record<string, string | undefined> = {};
  for (const { file, env } of await envValues(directory))
    if (ENV_FILES.includes(file)) Object.assign(merged, env);
  const prefix = merged.VITE_API_URL;
  if (!prefix?.startsWith("/")) return undefined;
  let config = "";
  for (const name of ["vite.config.ts", "vite.config.mts", "vite.config.js", "vite.config.mjs"])
    if (await exists(join(directory, name))) config = await readFile(join(directory, name), "utf8");
  if (!/\bproxy\b/.test(config)) return undefined;
  const literal = config.match(/["'`](https?:\/\/[^"'`\s]+)["'`]/)?.[1];
  const target =
    merged.API_PROXY_TARGET ??
    (literal ? new URL(prefix, literal).href : new URL(prefix, baseUrl).href);
  return { prefix, target: target.replace(/\/+$/, "") };
}

async function environmentReport(
  directory: string,
  baseUrl: string,
  proxy: DevProxy | undefined,
): Promise<string[]> {
  const report: string[] = [];
  for (const { file, env } of await envValues(directory)) {
    const value = env.VITE_API_URL;
    if (!value) continue;
    if (proxy && value === proxy.prefix) {
      report.push(`${file}: VITE_API_URL ${value} goes through the dev proxy`);
      continue;
    }
    const matches = value.replace(/\/$/, "") === baseUrl.replace(/\/$/, "");
    report.push(
      `${file}: VITE_API_URL ${matches ? "matches" : "differs from"} the configured API URL`,
    );
  }
  return report.length ? report : ["Environment: no VITE_API_URL override found in .env files"];
}

function authAdvice(auth: string, crossOrigin: boolean, host: string, remembered: boolean): string {
  switch (auth) {
    case "cookie":
      return crossOrigin
        ? `Cookie session: verify Domain/Path include the API host ${host}, Secure on HTTPS, and SameSite=None for cross-site use; or serve the API through the dev proxy (VITE_API_URL=/<prefix>, API_PROXY_TARGET=<api url>). HttpOnly cookie attributes cannot be inferred from config.`
        : "Cookie session: same origin in development; in production serve the admin on the API's site or let the backend accept its origin with credentials.";
    case "basic":
      return remembered
        ? "HTTP Basic: credentials are sent on every request."
        : 'HTTP Basic: credentials are sent on every request; set storage: "session" in src/app/auth.ts to keep the sign-in across reloads in this tab, and remember: { days: 30 } to offer "Keep me signed in".';
    case "bearer":
      return "Bearer token: connect the existing sign-in flow in src/app/auth.ts (login, refresh and me URLs).";
    case "api-key":
      return "API key: set the header or query name in src/app/auth.ts; keys stay in session storage by default.";
    case "oidc":
      return "OIDC: set the issuer and public client ID in src/app/auth.ts and register the admin's redirect URL.";
    case "gateway":
      return "Gateway: the gateway in front of the host signs people in; serve the admin behind it, on the API's site, and sign proxied requests in development from src/app/dev-proxy.ts.";
    default:
      return "Custom auth: implement the exported mechanism in src/app/auth.ts.";
  }
}

const REMEMBER = /\bremember\s*:\s*\{[^}]*\bdays\s*:\s*(\d+)/;

async function rememberedDays(directory: string): Promise<string | undefined> {
  return (await optionalText(join(directory, "src/app/auth.ts")))?.match(REMEMBER)?.[1];
}

function rememberReport(days: string | undefined): string[] {
  return days === undefined
    ? []
    : [
        `Keep me signed in: on for ${days} days; a ticked sign-in stays encrypted in this browser's IndexedDB until then, and script injected into the admin (XSS) could still use it.`,
      ];
}

function probeUrl(api: URL, resources: readonly { path: string; operations: { list: boolean } }[]) {
  const listed = resources.find(
    (resource) => resource.operations.list && !resource.path.includes("{"),
  );
  if (!listed) return api;
  return new URL(`${api.pathname.replace(/\/+$/, "")}${listed.path}`, api);
}

function statusNote(status: number): string {
  if (status >= 200 && status < 300) return "reachable";
  if (status === 401 || status === 403) return "reachable; sign-in required";
  return "endpoint missing or failing";
}

function schemaChanges(before: Metadata, after: Metadata): string[] {
  const oldResources = new Map(before.resources.map((resource) => [resource.name, resource]));
  const newResources = new Map(after.resources.map((resource) => [resource.name, resource]));
  const report: string[] = [];
  for (const name of [...newResources.keys()].sort()) {
    const current = newResources.get(name)!;
    const previous = oldResources.get(name);
    if (!previous) {
      report.push(`Live schema: added resource ${name}`);
      continue;
    }
    const oldFields = new Set(previous.fields.map((field) => field.name));
    const newFields = new Set(current.fields.map((field) => field.name));
    for (const field of [...newFields].sort())
      if (!oldFields.has(field)) report.push(`Live schema: added field ${name}.${field}`);
    for (const field of [...oldFields].sort())
      if (!newFields.has(field)) report.push(`Live schema: removed field ${name}.${field}`);
  }
  for (const name of [...oldResources.keys()].sort())
    if (!newResources.has(name)) report.push(`Live schema: removed resource ${name}`);
  return report.length ? report : ["Live schema matches generated resource and field names"];
}

async function themeReport(directory: string): Promise<string[]> {
  const path = join(directory, THEME_FILE);
  if (!(await exists(path))) return [`Theme: no ${THEME_FILE}; the default look is used`];
  const css = await readFile(path, "utf8");
  const issues = checkTheme(css);
  return [
    themeSource(css),
    ...(issues.length === 0
      ? [
          `Theme: ${THEME_FILE} keeps text, focus ring, icons and chart marks readable in light and dark`,
        ]
      : contrastLines(issues)),
  ];
}

function themeSource(css: string): string {
  const choice = readChoice(css);
  if (choice === undefined)
    return `Theme source: ${THEME_FILE} has no admigo-theme block; run admigo theme to pick a look`;
  if (choice.source !== undefined) return `Theme source: matched from ${choice.source}`;
  const preset = THEME_PRESETS.find(
    (candidate) => JSON.stringify(candidate.choice) === JSON.stringify(choice),
  );
  return preset === undefined
    ? "Theme source: a customized preset; run admigo theme --from <path|url> to match the site"
    : `Theme source: ${preset.name} preset; run admigo theme --from <path|url> to match the site`;
}

function allowedOrigin(response: Response, origin: string, credentials: RequestCredentials) {
  const allowed = response.headers.get("access-control-allow-origin");
  return allowed === origin || (allowed === "*" && credentials !== "include");
}

async function checkPreflight(
  target: URL,
  origin: string,
  auth: string,
  credentials: RequestCredentials,
  out: { readonly note: (line: string) => void; readonly problem: (line: string) => void },
): Promise<void> {
  const authHeader = auth === "api-key" ? "x-api-key" : "authorization";
  const preflight = await fetch(target, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": authHeader,
    },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  out.note(`CORS preflight: HTTP ${preflight.status}`);
  if (!preflight.ok) out.problem("CORS preflight failed");
  if (!allowedOrigin(preflight, origin, credentials))
    out.problem("CORS preflight origin mismatch or missing allow-origin header");
  const headers =
    preflight.headers
      .get("access-control-allow-headers")
      ?.toLowerCase()
      .split(",")
      .map((header) => header.trim()) ?? [];
  if (!headers.includes(authHeader))
    out.problem(`CORS preflight does not allow the ${authHeader} header`);
  const methods =
    preflight.headers
      .get("access-control-allow-methods")
      ?.split(",")
      .map((method) => method.trim()) ?? [];
  if (!methods.includes("GET") && !(methods.includes("*") && credentials !== "include"))
    out.problem("CORS preflight does not allow GET");
  if (
    credentials === "include" &&
    preflight.headers.get("access-control-allow-credentials") !== "true"
  )
    out.problem("CORS preflight does not allow credentials");
  await preflight.body?.cancel();
}

function cookieProblems(response: Response | undefined, host: string): string[] {
  const problems: string[] = [];
  for (const cookie of response?.headers.getSetCookie() ?? []) {
    const domain = cookie
      .match(/;\s*domain=([^;]+)/i)?.[1]
      ?.replace(/^\./, "")
      .toLowerCase();
    if (domain && host !== domain && !host.endsWith(`.${domain}`))
      problems.push("Set-Cookie domain does not match the API host");
    if (/SameSite=None/i.test(cookie) && !/;\s*Secure(?:;|$)/i.test(cookie))
      problems.push("SameSite=None cookie is missing Secure");
  }
  return problems;
}

async function versionReport(
  directory: string,
  manager: Manager,
  checkUpdates: boolean | undefined,
  lookup: ((manager: Manager, cwd: string, tag: string) => Promise<string>) | undefined,
): Promise<string[]> {
  const lines: string[] = [];
  for (const name of ["core", "ui"] as const) {
    const installed = await installedVersion(directory, `@admigo/${name}`);
    lines.push(
      installed
        ? `@admigo/${name}: installed ${installed}; expected ${versions[name]}; ${installed === versions[name] ? "version matches" : "version mismatch"}`
        : `@admigo/${name}: not installed; expected ${versions[name]}`,
    );
  }
  if (checkUpdates) {
    const current = (await installedVersion(directory, "@admigo/core")) ?? versions.core;
    try {
      const latest = await (lookup ?? registryVersion)(
        manager,
        directory,
        current.includes("-") ? "beta" : "latest",
      );
      const order = compareVersions(latest, current);
      lines.push(
        order > 0
          ? `Update available: Admigo ${latest} (installed ${current}); run admigo upgrade`
          : order < 0
            ? `Admigo ${current} is a local build; the newest release is ${latest}: run admigo upgrade --to ${latest} to install it from the registry`
            : `Admigo ${current} is the newest release`,
      );
    } catch {
      lines.push("Update check skipped: the registry did not answer");
    }
  }
  return lines;
}

export interface DoctorResult {
  readonly lines: string[];
  readonly problems: string[];
}

export async function doctor(
  options: ReadPermission & { cwd?: string; dir?: string; checkUpdates?: boolean },
  io: {
    log?: (message: string) => void;
    latest?: (manager: Manager, cwd: string, tag: string) => Promise<string>;
  } = {},
): Promise<DoctorResult> {
  const directory = await appDirectory(options.cwd ?? process.cwd(), options.dir);
  const config = await loadConfig(directory);
  const project = await detectProject(directory);
  const credentials = config.restOptions.credentials ?? "include";
  const problems: string[] = [];
  const report = [
    `Node ${process.version}; package manager ${project.manager}`,
    "Generated mode captures metadata at init/refresh; the app calls the live backend at runtime. Only dev:mock uses MSW.",
  ];
  const problem = (line: string) => {
    report.push(line);
    problems.push(line);
  };
  report.push(
    ...(await versionReport(directory, project.manager, options.checkUpdates, io.latest)),
  );
  const installation = savedAnswers(config.installation, problem);
  if (installation === undefined) {
    report.push(...(await themeReport(directory)), ...(await customizationReport(directory)));
    await configReport(config, report, problem);
    report.push(ANSWERS_SKIPPED);
    return finished(report, problems, io.log);
  }
  const app = { ...config, installation };
  const main = await optionalText(join(directory, MAIN_FILE));
  report.push(describeFormat(app.installation.defaults.format, main));
  report.push(deletePolicy(app.installation));
  const admin = app.installation.defaults.url;
  const proxy = await devProxy(directory, apiUrl(app.resolved.dataSource.baseUrl, admin));
  if (proxy) report.push(`Dev proxy: ${proxy.prefix} -> ${proxy.target}`);
  report.push(...(await environmentReport(directory, app.resolved.dataSource.baseUrl, proxy)));
  report.push(...(await themeReport(directory)));
  report.push(describeFavicons(await entrySource(directory), app.installation.defaults.favicons));
  report.push(...(await customizationReport(directory)));
  await configReport(app, report, problem);
  const api = apiUrl(proxy?.target ?? app.resolved.dataSource.baseUrl, admin);
  const origin = new URL(admin);
  const crossOrigin = !proxy && api.origin !== origin.origin;
  if (crossOrigin)
    report.push(
      `Cross-origin API: ${origin.origin} -> ${api.origin}; backend CORS must allow the admin origin.`,
    );
  const days = await rememberedDays(directory);
  report.push(authAdvice(app.installation.auth, crossOrigin, api.hostname, days !== undefined));
  report.push(...rememberReport(days));
  if (options.allowRead) {
    const permission = await savedReadPermission(directory, options);
    const target = probeUrl(api, app.resolved.resources);
    assertRead(target.href, permission);
    let response: Response | undefined;
    try {
      response = await fetch(target, {
        method: "GET",
        headers: crossOrigin ? { Origin: origin.origin } : {},
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      problem(
        `Backend reachability: GET ${target.pathname} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (response) {
      const line = `Backend reachability: GET ${target.pathname}: HTTP ${response.status} (${statusNote(response.status)})`;
      if (response.status === 404 || response.status >= 500) problem(line);
      else report.push(line);
    }
    if (response && crossOrigin) {
      const corsProblem = (line: string) =>
        problem(
          `${line}. Fix the backend CORS settings or use the dev proxy (VITE_API_URL=${api.pathname.replace(/\/+$/, "") || "/api"}, API_PROXY_TARGET=${api.href.replace(/\/+$/, "")}).`,
        );
      if (allowedOrigin(response, origin.origin, credentials))
        report.push("CORS origin allows the admin");
      else corsProblem("CORS origin mismatch or missing allow-origin header");
      if (
        credentials === "include" &&
        response.headers.get("access-control-allow-credentials") !== "true"
      )
        corsProblem(
          "Cookie CORS requires Access-Control-Allow-Credentials: true and an explicit origin",
        );
      if (["bearer", "basic", "oidc", "api-key"].includes(app.installation.auth))
        await checkPreflight(target, origin.origin, app.installation.auth, credentials, {
          note: (line) => report.push(line),
          problem: corsProblem,
        });
    }
    for (const line of cookieProblems(response, api.hostname)) problem(line);
    await response?.body?.cancel();
    const source = app.installation.source;
    if (source.input && ["openapi", "postgrest", "graphql"].includes(source.kind)) {
      const root = resolve(
        directory,
        ...app.installation.directory
          .split(/[\\/]/)
          .filter((part) => part && part !== ".")
          .map(() => ".."),
      );
      const live = await loadSource(source, {
        root,
        permission,
        mapping: "mapping" in app.restOptions ? app.restOptions.mapping : undefined,
      });
      report.push(...live.warnings, ...schemaChanges(app.generated, live.generated));
    } else report.push("Live schema comparison skipped; this source has no schema input.");
  } else {
    report.push(
      "Backend reachability and response CORS checks skipped; pass --allow-read for explicit consent.",
      "Live schema comparison skipped; pass --allow-read for explicit consent.",
    );
  }
  return finished(report, problems, io.log);
}

const ANSWERS_SKIPPED =
  "Format, delete policy, dev proxy, environment, site icon, sign-in and backend checks skipped until the saved installation answers load.";

function savedAnswers(
  installation: unknown,
  problem: (line: string) => void,
): Installation | undefined {
  try {
    return parseInstallation(installation);
  } catch (error) {
    if (!(error instanceof InstallerError)) throw error;
    problem(error.safeMessage);
    return undefined;
  }
}

async function configReport(
  config: LoadedConfig,
  report: string[],
  problem: (line: string) => void,
): Promise<void> {
  for (const issue of validateConfig(config.resolved, {
    adapter: await adapterFor(config),
    overrides: config.overrides,
    generated: runtimeMetadata(config.generated),
  })) {
    const line = `${issue.code}: ${issue.path}: ${issue.message}`;
    if (issue.code === "adapter.configuration" || issue.severity === "warning") report.push(line);
    else problem(line);
  }
}

function finished(
  report: string[],
  problems: string[],
  log: ((message: string) => void) | undefined,
): DoctorResult {
  report.push(
    problems.length
      ? `${problems.length} problem${problems.length === 1 ? "" : "s"} found.`
      : "No problems found.",
  );
  for (const message of report) (log ?? console.log)(message);
  return { lines: report, problems };
}
