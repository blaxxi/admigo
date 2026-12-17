import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Browser, BrowserType } from "playwright";
import allowlist from "../../../ui/visual-lint/allowlist.json" with { type: "json" };
import {
  renderSummary,
  severityOf,
  severityText,
  writeReport,
} from "../../../ui/visual-lint/report.ts";
import type { Report } from "../../../ui/visual-lint/report.ts";
import { runVisualLint } from "../../../ui/visual-lint/run.ts";
import { RULES } from "../../../ui/visual-lint/shared.ts";
import { CRAWL_RULES } from "../../../ui/visual-lint/site.ts";
import type { ResourceShape } from "../../../ui/visual-lint/site.ts";
import { resourceStructure } from "@admigo/core";
import { commandFor } from "../project/manager.js";
import type { Manager } from "../project/manager.js";
import { detectProject } from "../project/detect.js";
import { appDirectory, loadApp, loadConfig } from "../config/load.js";
import { InstallerError } from "../errors.js";
import { exists } from "../project/detect.js";

const DEFAULT_VIEWPORTS = "1440x900,1280x800,390x844";
const DEFAULT_SCHEMES = "light,dark";
const DEFAULT_SIDEBARS = "expanded,collapsed";
const CONCURRENCY = Math.max(2, Math.min(6, Math.floor(availableParallelism() / 2)));

function command(manager: Manager, action: Parameters<typeof commandFor>[1], args: string[]) {
  const resolved = commandFor(manager, action, args);
  return [resolved.command, ...resolved.args].join(" ");
}

function setup(manager: Manager): string {
  return `admigo check ui needs Playwright with Chromium in the admin app. Run \`${command(manager, "add", ["-D", "playwright", "@axe-core/playwright"])}\`, then \`${command(manager, "execute-local", ["playwright", "install", "chromium"])}\` in the admin directory.`;
}

async function managerOf(directory: string): Promise<Manager> {
  try {
    return (await detectProject(directory)).manager;
  } catch {
    return "npm";
  }
}

export interface CheckUiOptions {
  readonly cwd?: string;
  readonly dir?: string;
  readonly url?: string;
  readonly routes?: readonly string[];
  readonly only?: readonly string[];
  readonly viewports?: string;
  readonly schemes?: string;
  readonly sidebars?: string;
  readonly storageState?: string;
  readonly out?: string;
  readonly localOnly?: boolean;
  readonly strict?: boolean;
  readonly skip?: readonly string[];
  readonly allowlist?: string;
  readonly concurrency?: number;
  readonly signIn?: SignInCredentials;
}

export interface SignInCredentials {
  readonly username?: string;
  readonly password?: string;
  readonly apiKey?: string;
}

export interface CheckUiResult {
  readonly violations: number;
  readonly errors: number;
  readonly failed: boolean;
  readonly lines: readonly string[];
}

export interface CheckUiIo {
  readonly log?: (message: string) => void;
  readonly playwright?: () => Promise<unknown>;
  readonly axe?: boolean;
}

export function credentialsFromEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): SignInCredentials | undefined {
  const credentials = {
    ...(env.ADMIGO_CHECK_USERNAME && { username: env.ADMIGO_CHECK_USERNAME }),
    ...(env.ADMIGO_CHECK_PASSWORD && { password: env.ADMIGO_CHECK_PASSWORD }),
    ...(env.ADMIGO_CHECK_API_KEY && { apiKey: env.ADMIGO_CHECK_API_KEY }),
  };
  return Object.keys(credentials).length ? credentials : undefined;
}

async function signedInState(
  browser: Browser,
  url: URL,
  credentials: SignInCredentials,
): Promise<string> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(url.href, { waitUntil: "networkidle" });
    const password = page.locator('input[type="password"]');
    const key = page.locator('input[name="apiKey"]');
    await password.or(key).first().waitFor({ timeout: 15000 });
    if (credentials.apiKey !== undefined && (await key.count()) > 0) {
      await key.first().fill(credentials.apiKey);
      await key.first().press("Enter");
    } else {
      if (credentials.password === undefined)
        throw new InstallerError(
          "sign_in_failed",
          "The admin asks for a password; set ADMIGO_CHECK_USERNAME and ADMIGO_CHECK_PASSWORD.",
        );
      const identifier = page
        .locator('input[autocomplete="username"], input[autocomplete="email"], input[type="email"]')
        .first();
      if (credentials.username !== undefined) await identifier.fill(credentials.username);
      await password.first().fill(credentials.password);
      await page.locator('button[type="submit"]').first().click();
    }
    await page
      .waitForFunction(
        () => document.querySelector('input[type="password"], input[name="apiKey"]') === null,
        undefined,
        { timeout: 15000 },
      )
      .catch(() => {
        throw new InstallerError(
          "sign_in_failed",
          "Signing in to the admin did not leave the sign-in screen; check the credentials.",
        );
      });
    await page.waitForLoadState("networkidle");
    const state = await context.storageState();
    const session = await page.evaluate(() => ({
      origin: location.origin,
      entries: Object.entries(sessionStorage),
    }));
    const directory = await mkdtemp(join(tmpdir(), "admigo-check-ui-"));
    const path = join(directory, "state.json");
    await writeFile(path, JSON.stringify({ ...state, sessionStorage: [session] }), { mode: 0o600 });
    return path;
  } finally {
    await context.close();
  }
}

function isLoopback(url: URL): boolean {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  return (
    host === "localhost" || host.endsWith(".localhost") || host === "::1" || /^127\./.test(host)
  );
}

function isPlaywright(value: unknown): value is { readonly chromium: BrowserType } {
  if (typeof value !== "object" || value === null || !("chromium" in value)) return false;
  const { chromium } = value;
  return (
    typeof chromium === "object" &&
    chromium !== null &&
    "launch" in chromium &&
    typeof chromium.launch === "function"
  );
}

async function importFrom(base: string, name: string): Promise<unknown> {
  return import(pathToFileURL(createRequire(base).resolve(name)).href);
}

function resolvable(base: string, name: string): boolean {
  try {
    createRequire(base).resolve(name);
    return true;
  } catch {
    return false;
  }
}

async function loadPlaywright(directory: string, io: CheckUiIo): Promise<BrowserType> {
  const attempts = io.playwright
    ? [io.playwright]
    : [
        () => importFrom(join(directory, "package.json"), "playwright"),
        () => importFrom(import.meta.url, "playwright"),
      ];
  for (const attempt of attempts) {
    const loaded = await attempt().catch(() => undefined);
    const fallback =
      typeof loaded === "object" && loaded !== null && "default" in loaded
        ? loaded.default
        : undefined;
    for (const candidate of [loaded, fallback])
      if (isPlaywright(candidate)) return candidate.chromium;
  }
  throw new InstallerError("playwright_missing", setup(await managerOf(directory)));
}

async function checkerScript(): Promise<string> {
  for (const candidate of ["visual-lint.js", "../../dist/visual-lint.js"]) {
    const path = fileURLToPath(new URL(candidate, import.meta.url));
    if (await exists(path)) return readFile(path, "utf8");
  }
  throw new InstallerError(
    "visual_checks_missing",
    "The packaged visual checks are missing; reinstall @admigo/cli.",
  );
}

async function resourceShapes(
  directory: string,
  cwd: string,
  log: (message: string) => void,
): Promise<readonly ResourceShape[]> {
  const config = join(directory, "src/admin.config.ts");
  if (!(await exists(config))) return [];
  const app = await loadConfig(directory).catch((error: unknown) => {
    log(
      `Menu structure checks did not run: ${relative(cwd, config)} did not load (${error instanceof Error ? (error.message.split("\n")[0] ?? "") : String(error)}).`,
    );
    return undefined;
  });
  if (app === undefined) return [];
  const { resolved } = app;
  const structure = resourceStructure(resolved.resources);
  return resolved.resources.flatMap((def) => {
    const found = structure[def.name];
    return found === undefined
      ? []
      : [
          {
            name: def.name,
            role: found.role,
            list: def.operations.list,
            ...(found.parent === undefined ? {} : { parent: found.parent.resource }),
          },
        ];
  });
}

async function adminUrl(options: CheckUiOptions): Promise<{ url: URL; directory: string }> {
  const cwd = options.cwd ?? process.cwd();
  if (options.url !== undefined)
    return { url: new URL(options.url), directory: options.dir ?? cwd };
  const directory = await appDirectory(cwd, options.dir);
  const app = await loadApp(directory).catch((error: unknown) => {
    if (!(error instanceof InstallerError) || error.code !== "invalid_answers") throw error;
    throw new InstallerError(
      error.code,
      `${error.safeMessage} Or pass the running admin's address: admigo check ui <url>.`,
    );
  });
  return { url: new URL(app.installation.defaults.url), directory };
}

const MENU_RULES = CRAWL_RULES.filter((rule) => rule.startsWith("nav."));

function menuNote(options: CheckUiOptions, only: readonly string[] | undefined): string[] {
  if (options.routes === undefined || options.routes.length === 0) return [];
  if (only !== undefined && !MENU_RULES.some((rule) => only.includes(rule))) return [];
  return [
    `Menu rules (${MENU_RULES.join(", ")}) did not run: they compare the whole menu with the resource roles, so leave out --routes to run them.`,
  ];
}

function severityLine(report: Report): string {
  return `Severity: ${severityText(report)}. Errors (accessibility, developer text, config settings on screen, broken links and requests, raw labels, wrong identity marks and page shapes, an oversized menu) fail the check; warnings fail it only with --strict.`;
}

export async function checkUi(options: CheckUiOptions, io: CheckUiIo = {}): Promise<CheckUiResult> {
  const { url, directory } = await adminUrl(options);
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new InstallerError(
      "invalid_admin_url",
      "Pass the running admin's http or https address.",
    );
  if (options.localOnly === true && !isLoopback(url))
    throw new InstallerError(
      "local_admin_only",
      "check_ui only opens an admin running on this machine (localhost). Run `admigo check ui <url>` yourself for other hosts.",
    );
  const chromium = await loadPlaywright(directory, io);
  const manager = await managerOf(directory);
  const browser = await chromium.launch().catch((error: unknown) => {
    throw new InstallerError("playwright_missing", setup(manager), { message: String(error) });
  });
  let signedIn: string | undefined;
  try {
    const axe =
      io.axe ??
      (resolvable(join(directory, "package.json"), "@axe-core/playwright") ||
        resolvable(import.meta.url, "@axe-core/playwright"));
    if (options.signIn !== undefined && options.storageState === undefined)
      signedIn = await signedInState(browser, url, options.signIn);
    const storageState = options.storageState ?? signedIn;
    const only =
      options.skip === undefined
        ? options.only
        : (options.only ?? Object.keys(RULES)).filter((rule) => !options.skip?.includes(rule));
    const extra: unknown =
      options.allowlist === undefined ? [] : JSON.parse(await readFile(options.allowlist, "utf8"));
    const { report, images } = await runVisualLint({
      browser,
      baseUrl: url.href,
      script: await checkerScript(),
      allowlist: [...allowlist, ...(Array.isArray(extra) ? extra : [])],
      ...(options.routes === undefined ? {} : { routes: options.routes }),
      ...(only === undefined ? {} : { only }),
      viewports: options.viewports ?? DEFAULT_VIEWPORTS,
      schemes: options.schemes ?? DEFAULT_SCHEMES,
      sidebars: options.sidebars ?? DEFAULT_SIDEBARS,
      concurrency: options.concurrency ?? CONCURRENCY,
      crops: options.out === undefined ? 0 : 12,
      axe: axe ? "primary" : "off",
      ...(storageState === undefined ? {} : { storageState }),
      resources: await resourceShapes(
        directory,
        options.cwd ?? process.cwd(),
        io.log ?? console.log,
      ),
    });
    if (options.out !== undefined) await writeReport(options.out, report, images);
    const { errors, warnings, failedRoutes } = severityOf(report);
    const failed = errors > 0 || failedRoutes > 0 || (options.strict === true && warnings > 0);
    const lines = [
      ...(axe
        ? []
        : [
            `Accessibility checks did not run: @axe-core/playwright is not installed in the admin app. Run \`${command(manager, "add", ["-D", "@axe-core/playwright"])}\` to include them.`,
          ]),
      ...renderSummary(report),
      ...menuNote(options, only),
      severityLine(report),
      ...(options.out === undefined ? [] : [`Report: ${join(options.out, "report.md")}`]),
    ];
    for (const line of lines) (io.log ?? console.log)(line);
    return { violations: report.violations.length, errors: report.errors.length, failed, lines };
  } finally {
    await browser.close();
    if (signedIn !== undefined) await rm(join(signedIn, ".."), { recursive: true, force: true });
  }
}
