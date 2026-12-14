import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { checkerScript } from "./bundle.ts";
import { DEFAULT_VIEWPORTS } from "./crawl.ts";
import { writeReport } from "./report.ts";
import { runVisualLint } from "./run.ts";

const DEFAULT_OUT = ".superpowers/sdd/2026-11-12-plan-2c2-ui-mvp/visual-lint";
const DEFAULT_ALLOWLIST = fileURLToPath(new URL("allowlist.json", import.meta.url));

const OPTIONS = {
  "base-url": { env: "VISUAL_LINT_BASE_URL", fallback: "http://localhost:5173" },
  out: { env: "VISUAL_LINT_OUT", fallback: "" },
  allowlist: { env: "VISUAL_LINT_ALLOWLIST", fallback: DEFAULT_ALLOWLIST },
  config: { env: "VISUAL_LINT_CONFIG", fallback: "" },
  routes: { env: "VISUAL_LINT_ROUTES", fallback: "" },
  viewports: {
    type: "string",
    env: "VISUAL_LINT_VIEWPORTS",
    fallback: DEFAULT_VIEWPORTS,
  },
  schemes: { env: "VISUAL_LINT_SCHEMES", fallback: "light,dark" },
  sidebar: { env: "VISUAL_LINT_SIDEBAR", fallback: "expanded,collapsed" },
  concurrency: { env: "VISUAL_LINT_CONCURRENCY", fallback: "4" },
  crops: { env: "VISUAL_LINT_CROPS", fallback: "12" },
  axe: { env: "VISUAL_LINT_AXE", fallback: "all" },
  "storage-state": { env: "VISUAL_LINT_STORAGE_STATE", fallback: "" },
} as const;

type OptionName = keyof typeof OPTIONS;

function readOptions(): Readonly<Record<OptionName, string>> {
  const { values } = parseArgs({
    options: Object.fromEntries(
      Object.keys(OPTIONS).map((name) => [name, { type: "string" as const }]),
    ),
    allowPositionals: false,
  });
  const read = (name: OptionName): string => {
    const value = values[name];
    if (typeof value === "string" && value !== "") return value;
    const option = OPTIONS[name];
    return process.env[option.env] ?? option.fallback;
  };
  return {
    "base-url": read("base-url"),
    out: read("out"),
    allowlist: read("allowlist"),
    config: read("config"),
    routes: read("routes"),
    viewports: read("viewports"),
    schemes: read("schemes"),
    sidebar: read("sidebar"),
    concurrency: read("concurrency"),
    crops: read("crops"),
    axe: read("axe"),
    "storage-state": read("storage-state"),
  };
}

function workspaceRoot(): string {
  for (let directory = process.cwd(); ; directory = dirname(directory)) {
    if (existsSync(join(directory, "pnpm-workspace.yaml"))) return directory;
    if (dirname(directory) === directory) return process.cwd();
  }
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

async function main(): Promise<number> {
  const options = readOptions();
  const root = workspaceRoot();
  const out = resolve(root, options.out === "" ? DEFAULT_OUT : options.out);
  const browser = await chromium.launch();
  try {
    const { report, images } = await runVisualLint({
      browser,
      baseUrl: options["base-url"],
      script: await checkerScript(),
      routes: options.routes.split(","),
      viewports: options.viewports,
      schemes: options.schemes,
      sidebars: options.sidebar,
      concurrency: Number(options.concurrency),
      crops: Number(options.crops),
      axe: options.axe === "all" ? "all" : "primary",
      settings: options.config === "" ? undefined : await readJson(options.config),
      allowlist: existsSync(options.allowlist) ? await readJson(options.allowlist) : undefined,
      ...(options["storage-state"] === ""
        ? {}
        : { storageState: resolve(options["storage-state"]) }),
      log: (message) => process.stdout.write(`visual lint: ${message}\n`),
    });
    await writeReport(out, report, images);
    process.stdout.write(
      `visual lint: ${report.violations.length} violations, ${report.allowed.length} allowed, ${report.errors.length} errors\nvisual lint: ${join(out, "report.md")}\n`,
    );
    return report.violations.length > 0 || report.errors.length > 0 ? 1 : 0;
  } finally {
    await browser.close();
  }
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(
      `visual lint failed: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 2;
  },
);
