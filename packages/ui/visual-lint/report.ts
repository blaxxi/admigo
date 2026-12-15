import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BLOCKING_RULES, FIXES, RULES } from "./shared.ts";
import type { PageKind, Proposal, Scheme, SidebarState, Violation } from "./shared.ts";

const FILTERS = ["selector", "message", "route", "viewport", "scheme", "sidebar"] as const;
const PER_RULE = 5;
const MEANINGS: ReadonlyMap<string, string> = new Map(Object.entries(RULES));
const REMEDIES: ReadonlyMap<string, string> = new Map(Object.entries(FIXES));

type Filter = (typeof FILTERS)[number];

export type AllowEntry = { readonly rule: string; readonly reason: string } & Partial<
  Readonly<Record<Filter, string>>
>;

export interface Occurrence extends Violation {
  readonly id: string;
  readonly route: string;
  readonly url: string;
  readonly viewport: string;
  readonly scheme: Scheme;
  readonly sidebar: SidebarState;
  readonly screenshot?: string;
}

export interface Allowed extends Occurrence {
  readonly reason: string;
}

export interface RouteInfo {
  readonly path: string;
  readonly kind: PageKind;
  readonly screenshot?: string;
}

export interface RunError {
  readonly route: string;
  readonly combo: string;
  readonly message: string;
}

export interface Report {
  readonly generatedAt: string;
  readonly baseUrl: string;
  readonly routes: readonly RouteInfo[];
  readonly combos: readonly string[];
  readonly violations: readonly Occurrence[];
  readonly allowed: readonly Allowed[];
  readonly unusedAllowlist: readonly AllowEntry[];
  readonly proposals: readonly (Proposal & { readonly route: string })[];
  readonly errors: readonly RunError[];
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseAllowlist(input: unknown): AllowEntry[] {
  if (!Array.isArray(input)) throw new Error("The allowlist must be a list of entries.");
  return input.map((entry: unknown, index) => {
    if (!isRecord(entry)) throw new Error(`Allowlist entry ${index + 1} is not an object.`);
    const { rule, reason } = entry;
    if (typeof rule !== "string" || !MEANINGS.has(rule))
      throw new Error(`Allowlist entry ${index + 1} names an unknown rule: ${String(rule)}.`);
    if (typeof reason !== "string" || reason.trim() === "")
      throw new Error(`Allowlist entry ${index + 1} (${rule}) needs a reason.`);
    const filters: Partial<Record<Filter, string>> = {};
    for (const filter of FILTERS) {
      const value = entry[filter];
      if (value === undefined) continue;
      if (typeof value !== "string")
        throw new Error(`Allowlist entry ${index + 1} (${rule}) has a non-string ${filter}.`);
      filters[filter] = value;
    }
    return { rule, ...filters, reason };
  });
}

function matchesFilter(pattern: string | undefined, value: string): boolean {
  if (pattern === undefined) return true;
  if (pattern.length > 2 && pattern.startsWith("/") && pattern.endsWith("/"))
    return new RegExp(pattern.slice(1, -1), "u").test(value);
  return value.includes(pattern);
}

function matches(entry: AllowEntry, occurrence: Occurrence): boolean {
  return (
    entry.rule === occurrence.rule &&
    FILTERS.every((filter) => matchesFilter(entry[filter], occurrence[filter]))
  );
}

export function applyAllowlist(
  occurrences: readonly Occurrence[],
  entries: readonly AllowEntry[],
): { violations: Occurrence[]; allowed: Allowed[]; unused: AllowEntry[] } {
  const used = new Set<AllowEntry>();
  const violations: Occurrence[] = [];
  const allowed: Allowed[] = [];
  for (const occurrence of occurrences) {
    const entry = entries.find((candidate) => matches(candidate, occurrence));
    if (entry === undefined) {
      violations.push(occurrence);
      continue;
    }
    used.add(entry);
    allowed.push({ ...occurrence, reason: entry.reason });
  }
  return { violations, allowed, unused: entries.filter((entry) => !used.has(entry)) };
}

function comboOf(occurrence: Occurrence): string {
  return `${occurrence.viewport} · ${occurrence.scheme} · sidebar ${occurrence.sidebar}`;
}

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

function escapeCell(text: string): string {
  return text.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function ruleTable(violations: readonly Occurrence[]): string[] {
  const counts = [...groupBy(violations, (item) => item.rule)].sort(
    (a, b) => b[1].length - a[1].length,
  );
  return [
    "| Rule | Count | Meaning | Fix |",
    "|---|---|---|---|",
    ...counts.map(
      ([rule, items]) =>
        `| ${rule} | ${items.length} | ${MEANINGS.get(rule) ?? ""} | ${REMEDIES.get(rule) ?? ""} |`,
    ),
  ];
}

function violationLine(item: Occurrence): string[] {
  const lines = [`- **${item.rule}** ${escapeCell(item.message)}`];
  if (item.selector !== "") lines.push(`  - \`${item.selector}\``);
  if (item.screenshot !== undefined) lines.push(`  - ![${item.id}](${item.screenshot})`);
  return lines;
}

export interface Severity {
  readonly errors: number;
  readonly warnings: number;
  readonly failedRoutes: number;
}

export function severityOf(report: Report): Severity {
  const errors = report.violations.filter((item) => BLOCKING_RULES.has(item.rule)).length;
  return {
    errors,
    warnings: report.violations.length - errors,
    failedRoutes: report.errors.length,
  };
}

export function severityText(report: Report): string {
  const { errors, warnings, failedRoutes } = severityOf(report);
  const failed = failedRoutes === 0 ? "" : `, ${count(failedRoutes, "route")} failed to load`;
  return `${count(errors, "error")}, ${count(warnings, "warning")}, ${report.allowed.length} allowed${failed}`;
}

export function renderMarkdown(report: Report): string {
  const lines = [
    "# Visual lint report",
    "",
    `Base URL ${report.baseUrl}, generated ${report.generatedAt}.`,
    `${report.routes.length} routes × ${report.combos.length} views; ${severityText(report)}.`,
    "",
  ];
  if (report.violations.length === 0) lines.push("No violations.", "");
  else lines.push("## Summary by rule", "", ...ruleTable(report.violations), "");
  const byRoute = groupBy(report.violations, (item) => item.route);
  for (const route of report.routes) {
    const items = byRoute.get(route.path);
    if (items === undefined) continue;
    lines.push(`## ${route.path} (${route.kind})`, "");
    if (route.screenshot !== undefined) lines.push(`![${route.path}](${route.screenshot})`, "");
    for (const [combo, comboItems] of groupBy(items, comboOf)) {
      lines.push(`### ${combo}`, "");
      for (const [rule, ruleItems] of groupBy(comboItems, (item) => item.rule)) {
        lines.push(...ruleItems.slice(0, PER_RULE).flatMap(violationLine));
        if (ruleItems.length > PER_RULE)
          lines.push(
            `- **${rule}** and ${ruleItems.length - PER_RULE} more like these (see report.json)`,
          );
      }
      lines.push("");
    }
  }
  if (report.allowed.length > 0) {
    lines.push(
      "## Allowed",
      "",
      "| Rule | Route | View | Selector | Reason |",
      "|---|---|---|---|---|",
    );
    for (const item of report.allowed)
      lines.push(
        `| ${item.rule} | ${item.route} | ${escapeCell(comboOf(item))} | \`${escapeCell(item.selector)}\` | ${escapeCell(item.reason)} |`,
      );
    lines.push("");
  }
  if (report.unusedAllowlist.length > 0) {
    lines.push("## Unused allowlist entries", "");
    for (const entry of report.unusedAllowlist) lines.push(`- ${entry.rule}: ${entry.reason}`);
    lines.push("");
  }
  if (report.proposals.length > 0) {
    lines.push("## Proposed data-baseline-group markers", "");
    for (const [selector, items] of groupBy(report.proposals, (item) => item.selector))
      lines.push(
        `- \`${selector}\` on ${[...new Set(items.map((item) => item.route))].join(", ")}: ${items[0]?.suggestion ?? ""}`,
      );
    lines.push("");
  }
  if (report.errors.length > 0) {
    lines.push("## Errors", "");
    for (const error of report.errors)
      lines.push(`- ${error.route} (${error.combo}): ${escapeCell(error.message)}`);
    lines.push("");
  }
  return lines.join("\n");
}

function count(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}

export function renderSummary(report: Report, perRule = PER_RULE): string[] {
  const lines = [
    `${count(report.routes.length, "route")} × ${count(report.combos.length, "view")} against ${report.baseUrl}: ${count(report.violations.length, "violation")}${report.errors.length === 0 ? "" : `, ${count(report.errors.length, "route")} failed to load`}.`,
  ];
  const byRule = [...groupBy(report.violations, (item) => item.rule)].sort(
    (a, b) => b[1].length - a[1].length,
  );
  for (const [rule, items] of byRule) {
    lines.push(`${rule} (${items.length}): ${MEANINGS.get(rule) ?? ""}`);
    const fix = REMEDIES.get(rule);
    if (fix !== undefined) lines.push(`  Fix: ${fix}`);
    for (const item of items.slice(0, perRule))
      lines.push(
        `  ${item.route}, ${comboOf(item)}: ${item.message}${item.selector === "" ? "" : ` (${item.selector})`}`,
      );
    if (items.length > perRule) lines.push(`  and ${items.length - perRule} more`);
  }
  if (report.errors.length > 0) {
    lines.push("Failed to load:");
    for (const error of report.errors)
      lines.push(`  ${error.route} (${error.combo}): ${error.message}`);
  }
  if (report.violations.length === 0 && report.errors.length === 0) lines.push("No violations.");
  return lines;
}

export async function writeReport(
  directory: string,
  report: Report,
  images: ReadonlyMap<string, Buffer>,
): Promise<void> {
  await rm(join(directory, "screenshots"), { recursive: true, force: true });
  await mkdir(join(directory, "screenshots"), { recursive: true });
  await Promise.all([...images].map(([path, image]) => writeFile(join(directory, path), image)));
  await writeFile(join(directory, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(join(directory, "report.md"), renderMarkdown(report));
}
