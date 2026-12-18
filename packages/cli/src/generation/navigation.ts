import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createTwoFilesPatch } from "diff";
import { parseModule } from "magicast";
import { check, format } from "prettier";
import { glob } from "tinyglobby";
import { resourceStructure } from "@admigo/core";
import type { ResourceDef, ResourceStructure } from "@admigo/core";
import { DEFAULT_THRESHOLDS } from "../../../ui/visual-lint/shared.ts";
import type { Prompter } from "../interview/run.js";
import type { FileWriter } from "./changes.js";
import { isNode, keyOf, stringOf, walk } from "../internal/ast.js";
import type { Node } from "../internal/ast.js";
import type { Metadata } from "../sources/load.js";
import type { SourceText } from "./summary.js";
import { formattingFor } from "../internal/files.js";

export type NavigationGap =
  | { readonly resource: string; readonly file: string; readonly group?: string }
  | { readonly file: string; readonly runtime: true };

const WRAPPERS = new Set([
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
  "ParenthesizedExpression",
]);
const DYNAMIC = new Set([
  "ArrayExpression",
  "Identifier",
  "CallExpression",
  "MemberExpression",
  "ConditionalExpression",
  "LogicalExpression",
]);

function unwrap(node: unknown): unknown {
  let current = node;
  while (isNode(current) && WRAPPERS.has(current.type)) current = current.expression;
  return current;
}

function elements(node: unknown): unknown[] | undefined {
  const array = unwrap(node);
  if (!isNode(array) || array.type !== "ArrayExpression" || !Array.isArray(array.elements))
    return undefined;
  const items = array.elements.map(unwrap);
  return items.every((item) => isNode(item) && item.type !== "SpreadElement") ? items : undefined;
}

function properties(node: unknown): Map<string, unknown> | undefined {
  if (!isNode(node) || node.type !== "ObjectExpression" || !Array.isArray(node.properties))
    return undefined;
  const own = new Map<string, unknown>();
  for (const property of node.properties) {
    if (!isNode(property) || property.type === "SpreadElement") return undefined;
    const key = keyOf(property.key);
    if (key !== undefined && property.type !== "ObjectMethod") own.set(key, unwrap(property.value));
  }
  return own;
}

function targetName(node: unknown): string | undefined {
  const own = properties(unwrap(node));
  return stringOf(unwrap(node)) ?? (own && stringOf(own.get("resource") ?? own.get("path")));
}

function rawElements(node: unknown): readonly Node[] | undefined {
  const array = unwrap(node);
  if (!isNode(array) || array.type !== "ArrayExpression" || !Array.isArray(array.elements))
    return undefined;
  const items: unknown[] = array.elements;
  return items.every((item) => isNode(item) && item.type !== "SpreadElement")
    ? (items as Node[])
    : undefined;
}

interface Target {
  readonly node: Node;
  readonly name: string;
}

interface Entry {
  readonly node: Node;
  readonly names: readonly string[];
  readonly hub?: { readonly list: Node; readonly targets: readonly Target[] };
}

interface Group {
  readonly node: Node;
  readonly label: string;
  readonly list: Node;
  readonly entries: readonly Entry[];
}

interface Menu {
  readonly property: Node;
  readonly list: Node;
  readonly groups: readonly Group[];
}

function targetsOf(list: unknown): Target[] | undefined {
  const targets = rawElements(list)?.map((node) => ({ node, name: targetName(node) }));
  return targets?.every((target): target is Target => target.name !== undefined)
    ? targets
    : undefined;
}

function entryOf(node: Node): Entry | undefined {
  const own = properties(unwrap(node));
  if (!own?.has("items")) {
    const name = targetName(node);
    return name === undefined ? undefined : { node, names: [name] };
  }
  const list = own.get("items");
  const targets = targetsOf(list);
  return targets === undefined || !isNode(list)
    ? undefined
    : { node, names: targets.map((target) => target.name), hub: { list, targets } };
}

function groupOf(node: Node): Group | undefined {
  const own = properties(unwrap(node));
  const list = own?.get("items");
  const entries = rawElements(list)?.map(entryOf);
  if (!own || !isNode(list) || !entries?.every((entry) => entry !== undefined)) return undefined;
  return { node, label: stringOf(own.get("label")) ?? "", list, entries: entries as Entry[] };
}

function namesOf(group: Group): string[] {
  return group.entries.flatMap((entry) => entry.names);
}

function navigationGroups(source: SourceText): {
  readonly menus: Menu[];
  readonly unlisted: string[];
  readonly runtime: boolean;
} {
  let root: unknown;
  try {
    root = parseModule(source.text).$ast;
  } catch {
    return { menus: [], unlisted: [], runtime: false };
  }
  const menus: Menu[] = [];
  const unlisted: string[] = [];
  let runtime = false;
  walk(root, (node) => {
    const property = node.type === "ObjectProperty" || node.type === "Property";
    if (property && keyOf(node.key) === "unlisted")
      unlisted.push(...(elements(node.value) ?? []).flatMap((item) => stringOf(item) ?? []));
    if (property && keyOf(node.key) === "navigation") {
      const value = unwrap(node.value);
      const groups = rawElements(value)?.map(groupOf);
      if (isNode(value) && groups?.every((group) => group !== undefined))
        menus.push({ property: node, list: value, groups: groups as Group[] });
      else if (isNode(value) && DYNAMIC.has(value.type)) runtime = true;
    }
  });
  return { menus, unlisted, runtime };
}

type Roles = Readonly<Record<string, ResourceStructure>>;

const STATUS_ROLES: ReadonlySet<string> = new Set(["monitor", "stats"]);
const DATA_HUB_MIN = 2;

interface Placement {
  readonly menu: readonly ResourceDef[];
  readonly status: boolean;
  readonly hub: boolean;
}

function placement(rest: readonly ResourceDef[], roles: Roles): Placement {
  const roleOf = (def: ResourceDef) => roles[def.name]?.role ?? "entity";
  const shown = rest.filter((def) => roleOf(def) !== "child");
  const monitors = shown.filter((def) => STATUS_ROLES.has(roleOf(def)));
  const references = shown.filter((def) => roleOf(def) === "reference");
  const hubbed = new Set(references.length >= DATA_HUB_MIN ? references : []);
  return {
    menu: shown.filter((def) => !STATUS_ROLES.has(roleOf(def)) && !hubbed.has(def)),
    status: monitors.length > 0,
    hub: hubbed.size > 0,
  };
}

type GapSource = Pick<Metadata, "operations"> & { readonly resources: readonly ResourceDef[] };

function shared(values: readonly (readonly string[])[]): ReadonlySet<string> {
  const [first = [], ...rest] = values;
  return new Set(first.filter((value) => rest.every((other) => other.includes(value))));
}

export function navigationGaps(after: GapSource, sources: readonly SourceText[]): NavigationGap[] {
  const browsable = after.resources.filter(
    (resource) => resource.operations.list && resource.kind !== "report",
  );
  const ownTags = (resource: string) =>
    after.operations
      .filter((operation) => operation.resource === resource)
      .flatMap((operation) => operation.tags);
  const ownPrefix = (resource: string) =>
    after.resources.find((item) => item.name === resource)?.path.split("/")[1] ?? "";
  const commonTags = shared(browsable.map((resource) => ownTags(resource.name)));
  const commonPrefix = shared(browsable.map((resource) => [ownPrefix(resource.name)]));
  const tags = (resource: string) =>
    new Set(ownTags(resource).filter((tag) => !commonTags.has(tag)));
  const prefix = (resource: string) => {
    const own = ownPrefix(resource);
    return own === "" || commonPrefix.has(own) ? undefined : own;
  };
  const roles = resourceStructure(after.resources);
  const gaps: NavigationGap[] = [];
  for (const source of sources) {
    const { menus, unlisted, runtime } = navigationGroups(source);
    const groups = menus.flatMap((menu) =>
      menu.groups.map((group) => ({ label: group.label, items: namesOf(group) })),
    );
    if (runtime) {
      gaps.push({ file: source.path, runtime: true });
      continue;
    }
    if (!groups.length) continue;
    const listed = new Set([...groups.flatMap((group) => group.items), ...unlisted]);
    const rest = browsable.filter((resource) => !listed.has(resource.name));
    for (const resource of placement(rest, roles).menu) {
      const own = tags(resource.name);
      const mine = prefix(resource.name);
      const scored = groups
        .map((group) => ({
          group,
          score:
            group.items.filter((item) => [...tags(item)].some((tag) => own.has(tag))).length * 2 +
            group.items.filter((item) => mine !== undefined && prefix(item) === mine).length,
        }))
        .filter((candidate) => candidate.score > 0)
        .sort((a, b) => b.score - a.score);
      gaps.push({
        resource: resource.name,
        file: source.path,
        ...(scored[0]?.group.label && { group: scored[0].group.label }),
      });
    }
  }
  return gaps;
}

export async function appSources(directory: string): Promise<SourceText[]> {
  const files = await glob("src/**/*.{ts,tsx}", {
    cwd: directory,
    ignore: [
      "src/admin.generated.ts",
      "src/admin.policy.ts",
      "src/admin.config.ts",
      "src/shared/api/**",
    ],
  });
  return Promise.all(
    files
      .sort()
      .map(async (path) => ({ path, text: await readFile(join(directory, path), "utf8") })),
  );
}

export const NAVIGATION_CHOICES = ["rewrite", "drop", "keep"] as const;
export type NavigationChoice = (typeof NAVIGATION_CHOICES)[number];
type Fix = Exclude<NavigationChoice, "keep">;

export interface NavigationReview {
  readonly path: string;
  readonly file: string;
  readonly before: string;
  readonly problems: readonly string[];
  readonly fixes: { readonly rewrite?: string; readonly drop?: string };
}

const { menuEntries: MENU_ENTRIES, menuGroup: MENU_GROUP } = DEFAULT_THRESHOLDS;

function bounds(node: Node): readonly [number, number] {
  const { start, end } = node;
  if (typeof start !== "number" || typeof end !== "number")
    throw new Error(`The ${node.type} node has no source position`);
  return [start, end];
}

function slice(text: string, node: Node): string {
  return text.slice(...bounds(node));
}

function listText(text: string, list: Node, kept: readonly string[]): string {
  const items = rawElements(list) ?? [];
  const first = items[0];
  const last = items.at(-1);
  const source = items.map((item) => slice(text, item));
  const same = kept.length === source.length && kept.every((part, index) => part === source[index]);
  if (first === undefined || last === undefined || same) return slice(text, list);
  const [start, end] = bounds(list);
  const second = items[1];
  const separator = second === undefined ? ", " : text.slice(bounds(first)[1], bounds(second)[0]);
  return `${text.slice(start, bounds(first)[0])}${kept.join(separator)}${text.slice(bounds(last)[1], end)}`;
}

function replaced(text: string, node: Node, part: Node, replacement: string): string {
  const [start, end] = bounds(node);
  const [from, to] = bounds(part);
  return `${text.slice(start, from)}${replacement}${text.slice(to, end)}`;
}

function rewritten(text: string, menu: Menu, stays: (name: string) => boolean): string | undefined {
  const groups = menu.groups.flatMap((group) => {
    const entries = group.entries.flatMap((entry) => {
      if (entry.hub === undefined) return entry.names.every(stays) ? [slice(text, entry.node)] : [];
      const targets = entry.hub.targets.filter((target) => stays(target.name));
      if (targets.length === 0) return [];
      const list = listText(
        text,
        entry.hub.list,
        targets.map((target) => slice(text, target.node)),
      );
      return [replaced(text, entry.node, entry.hub.list, list)];
    });
    if (entries.length === 0) return [];
    return [replaced(text, group.node, group.list, listText(text, group.list, entries))];
  });
  if (groups.length === 0) return undefined;
  const [start, end] = bounds(menu.list);
  return `${text.slice(0, start)}${listText(text, menu.list, groups)}${text.slice(end)}`;
}

function dropped(text: string, menu: Menu): string {
  const [start, end] = bounds(menu.property);
  const after = /^\s*,\s*/.exec(text.slice(end))?.[0];
  if (after !== undefined) return `${text.slice(0, start)}${text.slice(end + after.length)}`;
  const before = /,\s*$/.exec(text.slice(0, start))?.[0] ?? "";
  return `${text.slice(0, start - before.length)}${text.slice(end)}`;
}

interface Section {
  readonly label: string;
  readonly entries: number;
}

function sections(
  groups: readonly { readonly label: string; readonly entries: readonly (readonly string[])[] }[],
  resources: readonly ResourceDef[],
  roles: Roles,
  unlisted: ReadonlySet<string>,
): Section[] {
  const listed = resources.filter(
    (def) => def.operations.list && def.kind !== "report" && !unlisted.has(def.name),
  );
  const known = new Set(listed.map((def) => def.name));
  const shows = (name: string) => known.has(name) || name.startsWith("/");
  const placed = new Set(groups.flatMap((group) => group.entries.flat()));
  const { menu, status, hub } = placement(
    listed.filter((def) => !placed.has(def.name)),
    roles,
  );
  const records = menu.length + (status ? 1 : 0) + (hub ? 1 : 0);
  return [
    ...groups.map((group) => ({
      label: group.label,
      entries: group.entries.filter((names) => names.some(shows)).length,
    })),
    { label: "Records", entries: records },
  ].filter((section) => section.entries > 0);
}

function budgetProblems(menu: readonly Section[]): string[] {
  return [
    ...(menu.length > MENU_ENTRIES
      ? [
          `The menu has ${String(menu.length)} top-level entries; keep it at ${String(MENU_ENTRIES)} or fewer (nav.budget)`,
        ]
      : []),
    ...menu
      .filter((section) => section.entries > MENU_GROUP)
      .map(
        (section) =>
          `The "${section.label}" group has ${String(section.entries)} entries; keep groups at ${String(MENU_GROUP)} or fewer (nav.budget)`,
      ),
  ];
}

function roleProblem(name: string, found: ResourceStructure | undefined): string | undefined {
  if (found?.role === "child")
    return `"${name}" belongs inside ${found.parent === undefined ? "its parent" : `"${found.parent.resource}"`} but is a menu entry (nav.child-in-menu)`;
  if (found !== undefined && STATUS_ROLES.has(found.role))
    return `"${name}" is a ${found.role === "stats" ? "statistics resource" : "monitor"}: it belongs on the Status page, not in the menu (nav.monitor-as-table)`;
  return undefined;
}

async function tidy(path: string, before: string, after: string): Promise<string> {
  const options = { ...(await formattingFor(path)), filepath: path };
  return (await check(before, options)) ? format(after, options) : after;
}

export async function reviewNavigation(
  directory: string,
  resources: readonly ResourceDef[],
): Promise<NavigationReview | undefined> {
  const roles = resourceStructure(resources);
  for (const source of await appSources(directory)) {
    const { menus, unlisted, runtime } = navigationGroups(source);
    const menu = menus[0];
    if (runtime || menu === undefined) continue;
    const hidden = new Set(unlisted);
    const entries = (groups: readonly Group[]) =>
      groups.map((group) => ({
        label: group.label,
        entries: group.entries.map((entry) => entry.names),
      }));
    const names = [...new Set(menu.groups.flatMap(namesOf))];
    const problems = [
      ...names.flatMap((name) => roleProblem(name, roles[name]) ?? []),
      ...budgetProblems(sections(entries(menu.groups), resources, roles, hidden)),
    ];
    const path = join(directory, source.path);
    if (problems.length === 0)
      return { path, file: source.path, before: source.text, problems, fixes: {} };
    const stays = (name: string) => (roles[name]?.role ?? "entity") === "entity";
    const kept = menu.groups.flatMap((group) => {
      const left = group.entries
        .map((entry) => entry.names.filter(stays))
        .filter((list) => list.length > 0);
      return left.length === 0 ? [] : [{ label: group.label, entries: left }];
    });
    const text = rewritten(source.text, menu, stays);
    const fits =
      kept.length > 0 && budgetProblems(sections(kept, resources, roles, hidden)).length === 0;
    const rewrite = fits && text !== undefined ? await tidy(path, source.text, text) : undefined;
    return {
      path,
      file: source.path,
      before: source.text,
      problems,
      fixes: {
        ...(rewrite !== undefined && rewrite !== source.text && { rewrite }),
        drop: await tidy(path, source.text, dropped(source.text, menu)),
      },
    };
  }
  return undefined;
}

const FIXES: Readonly<Record<Fix, string>> = {
  rewrite:
    "Rewrite it from roles: keep your groups and take out children (they show inside their parents), monitors and statistics (the Status page) and reference data (the Data hub)",
  drop: "Drop it: the menu is built from resource roles, within the budget",
};

export interface SettleOptions {
  readonly choice?: NavigationChoice;
  readonly prompt?: Prompter;
  readonly log: (message: string) => void;
  readonly writer?: FileWriter;
  readonly dryRun?: boolean;
}

export function navigationLines(review: NavigationReview): string[] {
  if (review.problems.length === 0) return [];
  const offered: Fix[] = review.fixes.rewrite === undefined ? ["drop"] : ["rewrite", "drop"];
  return [
    `display.navigation in ${review.file} breaks the menu rules:`,
    ...review.problems.map((problem) => `  ${problem}`),
    `Fix it with admigo upgrade --navigation ${offered.join(" or --navigation ")}.`,
  ];
}

export async function settleNavigation(
  review: NavigationReview,
  options: SettleOptions,
): Promise<NavigationChoice> {
  const { log } = options;
  const nothing = `display.navigation in ${review.file} already follows the roles: nothing to change.`;
  if (review.problems.length === 0) {
    if (options.choice === "rewrite" || options.choice === "drop") log(nothing);
    return "keep";
  }
  const offered = (["rewrite", "drop"] as const).filter((fix) => review.fixes[fix] !== undefined);
  for (const fix of offered)
    log(
      `${FIXES[fix]}:\n${createTwoFilesPatch(review.file, review.file, review.before, review.fixes[fix] ?? "")}`,
    );
  if (options.dryRun) {
    log(`Dry run: ${review.file} unchanged.`);
    return "keep";
  }
  const choice =
    options.choice ??
    (await options.prompt?.select(
      `display.navigation in ${review.file} breaks the menu rules. Fix it?`,
      [
        ...offered.map((fix) => ({ value: fix, label: FIXES[fix] })),
        { value: "keep", label: "Keep it as it is" },
      ],
      offered[0],
    ));
  const after = choice === "rewrite" || choice === "drop" ? review.fixes[choice] : undefined;
  if (after === review.before) {
    log(nothing);
    return "keep";
  }
  if (after === undefined) {
    log(
      choice === "rewrite"
        ? `Rewriting ${review.file} from roles would still break the menu budget; run admigo upgrade --navigation drop to build the menu from roles.`
        : choice === "keep"
          ? `Kept display.navigation in ${review.file}.`
          : `Kept display.navigation in ${review.file}; run admigo upgrade --navigation ${offered.join(" or --navigation ")} to fix it.`,
    );
    return "keep";
  }
  await (options.writer ?? writeFile)(review.path, after);
  log(
    `Updated ${review.file}: ${choice === "rewrite" ? "menu rewritten from roles" : "menu built from roles"}.`,
  );
  return choice as Fix;
}
