import { readFile } from "node:fs/promises";
import type { Browser, BrowserContext, Page } from "playwright";
import { auditPage } from "./audit.ts";
import {
  combosOf,
  discoverSite,
  enterState,
  openRoute,
  parseRoute,
  parseViewports,
  routeLabel,
  stateScope,
} from "./crawl.ts";
import type { Combo, RouteTarget } from "./crawl.ts";
import { requestFindings, siteFindings } from "./site.ts";
import type { FailedRequest, PageShape, RelatedShape, ResourceShape, RouteShape } from "./site.ts";
import { applyAllowlist, parseAllowlist } from "./report.ts";
import type { Occurrence, Report, RouteInfo, RunError } from "./report.ts";
import {
  createContext,
  DEFAULT_PATTERNS,
  DEFAULT_SELECTORS,
  DEFAULT_THRESHOLDS,
  SITE_RULES,
} from "./shared.ts";
import type {
  Patterns,
  Proposal,
  Scheme,
  Selectors,
  SidebarState,
  Thresholds,
  Violation,
} from "./shared.ts";

const SCHEMES: readonly Scheme[] = ["light", "dark"];
const SIDEBARS: readonly SidebarState[] = ["expanded", "collapsed", "offcanvas"];

export type AxeScope = "all" | "primary" | "off";

export interface RunOptions {
  readonly browser: Browser;
  readonly baseUrl: string;
  readonly script: string;
  readonly routes?: readonly string[];
  readonly only?: readonly string[];
  readonly viewports: string;
  readonly schemes: string;
  readonly sidebars: string;
  readonly concurrency: number;
  readonly crops: number;
  readonly axe: AxeScope;
  readonly settings?: unknown;
  readonly allowlist?: unknown;
  readonly storageState?: string;
  readonly resources?: readonly ResourceShape[];
  readonly log?: (message: string) => void;
}

export interface RunResult {
  readonly report: Report;
  readonly images: ReadonlyMap<string, Buffer>;
}

interface Settings {
  readonly thresholds: Thresholds;
  readonly patterns: Patterns;
  readonly selectors: Selectors;
}

interface Collected {
  readonly route: RouteTarget;
  readonly combo: Combo;
  readonly url: string;
  readonly findings: readonly (Violation & { readonly image?: Buffer })[];
  readonly proposals: readonly Proposal[];
  readonly page?: Buffer;
  readonly failed: readonly FailedRequest[];
  readonly shape: PageShape;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function merged<T extends object>(defaults: T, input: unknown, name: string): T {
  if (input === undefined) return defaults;
  if (!isRecord(input)) throw new Error(`${name} in the config must be an object.`);
  const accepted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    const fallback: unknown = Reflect.get(defaults, key);
    if (fallback === undefined) throw new Error(`${name}.${key} is not a known setting.`);
    if (typeof value !== typeof fallback || Array.isArray(value) !== Array.isArray(fallback))
      throw new Error(
        `${name}.${key} must be a ${Array.isArray(fallback) ? "list" : typeof fallback}.`,
      );
    accepted[key] = value;
  }
  return Object.assign({ ...defaults }, accepted);
}

function settingsOf(input: unknown): Settings {
  const source = input ?? {};
  if (!isRecord(source)) throw new Error("The config file must be an object.");
  return {
    thresholds: merged(DEFAULT_THRESHOLDS, source.thresholds, "thresholds"),
    patterns: merged(DEFAULT_PATTERNS, source.patterns, "patterns"),
    selectors: merged(DEFAULT_SELECTORS, source.selectors, "selectors"),
  };
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, "utf8"));
}

function listOf<T extends string>(text: string, known: readonly T[], name: string): T[] {
  return text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => {
      const match = known.find((value) => value === part);
      if (match === undefined)
        throw new Error(`Unknown ${name} "${part}", expected ${known.join(", ")}.`);
      return match;
    });
}

async function pool<T>(jobs: readonly (() => Promise<T>)[], size: number): Promise<T[]> {
  const results: T[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const index = next;
      next += 1;
      const job = jobs[index];
      if (job !== undefined) results[index] = await job();
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, size) }, worker));
  return results;
}

function slug(path: string): string {
  return path.replaceAll(/[^a-z0-9]+/giu, "-").replaceAll(/^-|-$/gu, "") || "root";
}

interface Site {
  readonly menu: readonly string[];
  readonly links: readonly string[];
  readonly resources: readonly ResourceShape[];
  readonly related?: readonly RelatedShape[];
}

interface Plan {
  readonly site?: Site;
  readonly baseUrl: string;
  readonly routes: readonly RouteTarget[];
  readonly combos: readonly Combo[];
  readonly settings: Settings;
  readonly crops: number;
  readonly axe: AxeScope;
  readonly script: string;
  readonly only?: readonly string[];
  readonly storageState?: string;
}

interface SessionEntries {
  readonly origin: string;
  readonly entries: readonly (readonly [string, string])[];
}

async function sessionEntries(path: string | undefined): Promise<readonly SessionEntries[]> {
  if (path === undefined) return [];
  const state = await readJson(path);
  const saved: unknown = isRecord(state) ? state.sessionStorage : undefined;
  return Array.isArray(saved) ? saved.filter(isSessionEntries) : [];
}

function isSessionEntries(value: unknown): value is SessionEntries {
  return (
    isRecord(value) &&
    typeof value.origin === "string" &&
    Array.isArray(value.entries) &&
    value.entries.every(
      (entry: unknown) =>
        Array.isArray(entry) &&
        entry.length === 2 &&
        entry.every((part: unknown) => typeof part === "string"),
    )
  );
}

async function withSession(context: BrowserContext, path: string | undefined): Promise<void> {
  const saved = await sessionEntries(path);
  if (saved.length === 0) return;
  await context.addInitScript((all: readonly SessionEntries[]) => {
    for (const { origin, entries } of all)
      if (origin === location.origin)
        for (const [key, value] of entries)
          if (sessionStorage.getItem(key) === null) sessionStorage.setItem(key, value);
  }, saved);
}

const PHONE_BELOW = 640;
const REQUEST_TYPES: ReadonlySet<string> = new Set(["fetch", "xhr"]);

async function pageShape(page: Page, selectors: Selectors): Promise<PageShape> {
  return page.evaluate(
    ({ table, related, stacked }) => {
      const own = (element: Element) => element.closest(related) === null;
      const grid = [...document.querySelectorAll(`main ${table}`)].find(own);
      const head = grid?.querySelector("thead tr, [role=row]");
      const columns =
        head === null || head === undefined
          ? 0
          : [...head.children].filter((cell) => (cell.textContent ?? "").trim() !== "").length;
      const rows = [...document.querySelectorAll(`main ${stacked}`)].filter(own);
      const texts = rows.map(
        (row) =>
          new Set(
            [row, ...row.querySelectorAll("*")].flatMap((element) =>
              [...element.childNodes].flatMap((node) =>
                node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== ""
                  ? [(node.textContent ?? "").trim()]
                  : [],
              ),
            ),
          ).size,
      );
      return {
        columns,
        table: grid !== undefined,
        ...(texts.length === 0 ? {} : { stackedTexts: Math.max(...texts) }),
      };
    },
    { table: selectors.table, related: selectors.relatedList, stacked: selectors.stackedRow },
  );
}

async function auditCombo(
  browser: Browser,
  plan: Plan,
  combo: Combo,
  errors: RunError[],
): Promise<Collected[]> {
  const [primary] = plan.combos;
  const firstCollapsed = plan.combos.find((candidate) => candidate.sidebar === "collapsed");
  const isPrimary = combo === primary;
  const context = await browser.newContext({
    viewport: combo.viewport,
    colorScheme: combo.scheme,
    reducedMotion: "no-preference",
    hasTouch: combo.viewport.width < PHONE_BELOW,
    ...(plan.storageState === undefined ? {} : { storageState: plan.storageState }),
  });
  await withSession(context, plan.storageState);
  const collected: Collected[] = [];
  try {
    const page = await context.newPage();
    let failed: FailedRequest[] = [];
    page.on("response", (response) => {
      if (response.status() >= 400 && REQUEST_TYPES.has(response.request().resourceType()))
        failed.push({
          method: response.request().method(),
          url: response.url(),
          status: response.status(),
        });
    });
    for (const route of plan.routes) {
      const url = routeUrl(route.path, plan.baseUrl);
      failed = [];
      try {
        let shot: Buffer | undefined;
        const audit = async () => {
          await openRoute(page, url, combo, plan.settings.selectors);
          if (!(await enterState(page, route, plan.settings.selectors))) return undefined;
          shot = isPrimary ? await page.screenshot({ animations: "disabled" }) : undefined;
          const scope = stateScope(route.state);
          const whole = isPrimary && scope === undefined;
          return auditPage(page, {
            context: createContext({
              pageKind: route.kind,
              sidebar: combo.sidebar,
              ...plan.settings,
              ...(plan.only === undefined ? {} : { only: plan.only }),
              ...(scope === undefined ? {} : { scope }),
            }),
            probes: {
              transitions: isPrimary,
              presses: whole,
              rows: whole,
              refetch: whole,
              menus: whole,
              tooltips: combo === firstCollapsed && scope === undefined,
              axe: plan.axe === "all" || (plan.axe === "primary" && isPrimary),
            },
            script: plan.script,
            maxCrops: plan.crops,
          });
        };
        const result = await audit().catch(async (error: unknown) => {
          if (
            error instanceof Error &&
            /context was destroyed|interrupted by another navigation|still loading after/u.test(
              error.message,
            )
          )
            return audit();
          throw error;
        });
        if (result === undefined) continue;
        collected.push({
          route,
          combo,
          url,
          findings: result.findings,
          proposals: result.proposals,
          ...(shot === undefined ? {} : { page: shot }),
          failed: route.state === "expired" ? [] : failed,
          shape: await pageShape(page, plan.settings.selectors),
        });
      } catch (error) {
        errors.push({
          route: routeLabel(route),
          combo: combo.label,
          message:
            error instanceof Error
              ? (error.message.split("\n")[0] ?? error.message)
              : String(error),
        });
      }
    }
  } finally {
    await context.close();
  }
  return collected;
}

function wanted(plan: Plan, rule: string): boolean {
  return plan.only === undefined || plan.only.includes(rule);
}

function routeShapes(plan: Plan, collected: readonly Collected[]): RouteShape[] {
  return plan.routes
    .filter((route) => route.state === undefined)
    .map((route) => {
      const own = collected.filter((item) => item.route === route);
      const wide = own.find((item) => item.combo.viewport.width >= PHONE_BELOW)?.shape;
      const phone = own.find((item) => item.combo.viewport.width < PHONE_BELOW)?.shape;
      return {
        path: route.path,
        ...(wide === undefined ? {} : { wide }),
        ...(phone === undefined ? {} : { phone }),
      };
    });
}

function crawlFindings(plan: Plan, collected: readonly Collected[]): Collected[] {
  const [primary] = plan.combos;
  if (primary === undefined) return [];
  const found = siteFindings({
    baseUrl: plan.baseUrl,
    ...(plan.site ?? { menu: [], links: [], resources: [] }),
    routes: routeShapes(plan, collected),
  }).filter((finding) => wanted(plan, finding.rule));
  return found.map(({ route: path, ...finding }) => ({
    route: plan.routes.find((route) => route.path === path) ?? { path, kind: "other" },
    combo: primary,
    url: routeUrl(path, plan.baseUrl),
    findings: [finding],
    proposals: [],
    failed: [],
    shape: { columns: 0, table: false },
  }));
}

function assemble(
  plan: Plan,
  collected: readonly Collected[],
): {
  occurrences: Occurrence[];
  images: Map<string, Buffer>;
  routes: RouteInfo[];
  proposals: Report["proposals"];
} {
  const images = new Map<string, Buffer>();
  const occurrences: Occurrence[] = [];
  const proposals: (Proposal & { route: string })[] = [];
  const routeShots = new Map<string, string>();
  const once = new Set<string>();
  const order = (item: Collected): number =>
    plan.routes.indexOf(item.route) * 1000 + plan.combos.indexOf(item.combo);
  const sorted = [...collected].sort((a, b) => order(a) - order(b));
  for (const item of [...sorted, ...crawlFindings(plan, collected)]) {
    const label = routeLabel(item.route);
    if (item.page !== undefined) {
      const path = `screenshots/page-${slug(label)}.png`;
      images.set(path, item.page);
      routeShots.set(label, path);
    }
    const requests: readonly Collected["findings"][number][] = wanted(plan, "http.client-error")
      ? requestFindings(item.failed, plan.baseUrl)
      : [];
    for (const finding of [...item.findings, ...requests]) {
      const key = SITE_RULES.has(finding.rule)
        ? `${finding.rule}|${finding.message}`
        : finding.rule === "http.client-error"
          ? `${finding.rule}|${label}|${finding.message}`
          : undefined;
      if (key !== undefined && once.has(key)) continue;
      if (key !== undefined) once.add(key);
      const id = `v${occurrences.length + 1}`;
      const { image, ...violation } = finding;
      const screenshot = image === undefined ? undefined : `screenshots/${id}.png`;
      if (image !== undefined && screenshot !== undefined) images.set(screenshot, image);
      occurrences.push({
        ...violation,
        id,
        route: label,
        url: item.url,
        viewport: item.combo.viewportLabel,
        scheme: item.combo.scheme,
        sidebar: item.combo.sidebar,
        ...(screenshot === undefined ? {} : { screenshot }),
      });
    }
    for (const proposal of item.proposals) {
      if (!proposals.some((known) => known.selector === proposal.selector && known.route === label))
        proposals.push({ ...proposal, route: label });
    }
  }
  const routes = plan.routes.map((route) => {
    const info = { path: routeLabel(route), kind: route.kind };
    const screenshot = routeShots.get(info.path);
    return screenshot === undefined ? info : { ...info, screenshot };
  });
  return { occurrences, images, routes, proposals };
}

function routeUrl(path: string, baseUrl: string): string {
  const base = new URL(baseUrl);
  const root = base.pathname.replace(/\/$/u, "");
  const inside = root === "" || path === root || path.startsWith(`${root}/`);
  return new URL(inside ? path : `${root}/${path.replace(/^\//u, "")}`, base).href;
}

function routesOf(paths: readonly string[]): RouteTarget[] {
  const lists = paths
    .map((candidate) => candidate.split("@")[0] ?? candidate)
    .filter((candidate) => candidate.split("/").length === 2);
  return paths.map((path) => parseRoute(path, lists));
}

export async function runVisualLint(options: RunOptions): Promise<RunResult> {
  const settings = settingsOf(options.settings);
  const allowlist = options.allowlist === undefined ? [] : parseAllowlist(options.allowlist);
  const combos = combosOf(
    parseViewports(options.viewports),
    listOf(options.schemes, SCHEMES, "scheme"),
    listOf(options.sidebars, SIDEBARS, "sidebar state"),
  );
  const { browser, storageState } = options;
  const explicit = (options.routes ?? []).map((path) => path.trim()).filter((path) => path !== "");
  let routes: RouteTarget[];
  let site: Site | undefined;
  if (explicit.length > 0) routes = routesOf(explicit);
  else {
    const discovery = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      ...(storageState === undefined ? {} : { storageState }),
    });
    try {
      await withSession(discovery, storageState);
      const found = await discoverSite(
        await discovery.newPage(),
        options.baseUrl,
        settings.selectors,
      );
      routes = found.routes;
      site = {
        menu: found.menu,
        links: found.links,
        resources: options.resources ?? [],
        related: found.related,
      };
    } finally {
      await discovery.close();
    }
  }
  const plan: Plan = {
    ...(site === undefined ? {} : { site }),
    baseUrl: options.baseUrl,
    routes,
    combos,
    settings,
    crops: options.crops,
    axe: options.axe,
    script: options.script,
    ...(options.only === undefined ? {} : { only: options.only }),
    ...(storageState === undefined ? {} : { storageState }),
  };
  options.log?.(`${routes.length} routes × ${combos.length} views against ${plan.baseUrl}`);
  const errors: RunError[] = [];
  const collected = (
    await pool(
      combos.map((combo) => () => auditCombo(browser, plan, combo, errors)),
      options.concurrency,
    )
  ).flat();
  const assembled = assemble(plan, collected);
  const { violations, allowed, unused } = applyAllowlist(assembled.occurrences, allowlist);
  return {
    report: {
      generatedAt: new Date().toISOString(),
      baseUrl: plan.baseUrl,
      routes: assembled.routes,
      combos: combos.map((combo) => combo.label),
      violations,
      allowed,
      unusedAllowlist: unused,
      proposals: assembled.proposals,
      errors,
    },
    images: assembled.images,
  };
}
