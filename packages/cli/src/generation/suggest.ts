import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import pluralize from "pluralize-esm";
import { x } from "tinyexec";
import { glob } from "tinyglobby";
import { createQuery, resourceStructure } from "@admigo/core";
import { isEventDateName, nameWords } from "@admigo/core/primitives";
import type { ConfigOverrides, FieldDef, ResourceDef, ResourceStructure } from "@admigo/core";
import type { Metadata } from "../sources/load.js";

type SavedViews = NonNullable<ResourceDef["views"]>;

const QUEUE_VALUES =
  /^(?:pending|queued|in[-_ ]?review|review|needs[-_ ]?review|awaiting[-_ ]?\w+|failed|error|errored|quarantined|flagged|reported|open|new|draft|blocked|on[-_ ]?hold)$/i;
const STATUS_FIELD = /^(?:status|state|stage|phase)$/i;
const CREATED_FIELD = /^(?:created[-_]?at|inserted[-_]?at|created|createdAt|date[-_]?created)$/;

function words(value: string): string {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function sortable(field: FieldDef & { sortable?: boolean }): boolean {
  return field.sortable !== false;
}

const PAGE_SIZE_PARAM = /^(?:per[-_]?page|page[-_]?size|limit|first)$/i;

function declaredPageSize(resource: ResourceDef, operations: Metadata["operations"]) {
  const listing = operations.find(
    (operation) => operation.resource === resource.name && operation.crud === "list",
  );
  const size = listing?.params.find((param) => PAGE_SIZE_PARAM.test(param.name))?.field.default;
  return typeof size === "number" && Number.isInteger(size) && size > 0 ? size : undefined;
}

function isDated(field: FieldDef): boolean {
  return /date/.test(field.type) && sortable(field);
}

function newestFirst(resource: ResourceDef): FieldDef | undefined {
  return (
    resource.fields.find(
      (field) => isDated(field) && !field.nullable && isEventDateName(field.name),
    ) ?? resource.fields.find((field) => isDated(field) && CREATED_FIELD.test(field.name))
  );
}

function viewsFor(resource: ResourceDef, perPage: number | undefined): SavedViews {
  const page = perPage === undefined ? {} : { page: { kind: "offset" as const, page: 1, perPage } };
  const queues: SavedViews[number][] = [];
  const status = resource.fields.find(
    (field) => STATUS_FIELD.test(field.name) && (field.enumValues?.length ?? 0) > 1,
  );
  for (const value of status?.enumValues ?? []) {
    if (typeof value !== "string" || !QUEUE_VALUES.test(value)) continue;
    queues.push({
      id: value.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      resource: resource.name,
      name: words(value),
      scope: "global",
      query: createQuery({ filters: [{ field: status!.name, op: "eq", value }], ...page }),
    });
  }
  const newest = newestFirst(resource);
  if (!newest && queues.length === 0 && perPage === undefined) return [];
  return [
    {
      id: "all",
      resource: resource.name,
      name: "All",
      scope: "global",
      query: createQuery({
        ...(newest && { sort: [{ field: newest.name, dir: "desc" as const }] }),
        ...page,
      }),
      isDefault: true,
    },
    ...queues,
  ];
}

const PAGE_PARAM = /^(?:page|offset|cursor|after|skip)$/i;
const TITLE_NAMES: ReadonlySet<string> = new Set(["name", "title", "label"]);
const NAME_PARTS: ReadonlySet<string> = new Set(["first", "last", "middle", "given", "family"]);
const TEXT_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "text"]);
const UNIT_NAME = /\d|(?:usd|eur|gbp|ms|secs?|pct|percent|bytes)$/i;
const PLACEMENT: Readonly<Record<string, string>> = {
  monitor: "it folds into the Status page",
  stats: "it shows as metrics on the Status page",
  reference: "it moves to the Data hub",
};

interface StructureEntry {
  role?: ResourceStructure["role"];
  parent?: ResourceStructure["parent"];
  titleField?: string;
  relations?: Record<string, { pageSize: number }>;
}

export interface SuggestedStructure {
  readonly resources: Readonly<Record<string, StructureEntry>>;
  readonly notes: readonly string[];
}

function relationPageSize(operation: Metadata["operations"][number] | undefined) {
  const params = operation?.params ?? [];
  const size = params.find((param) => PAGE_SIZE_PARAM.test(param.name));
  if (size === undefined && !params.some((param) => PAGE_PARAM.test(param.name))) return undefined;
  const declared = size?.field.default;
  return typeof declared === "number" && Number.isInteger(declared) && declared > 0
    ? declared
    : defaultPageSize();
}

function defaultPageSize(): number {
  const { page } = createQuery();
  return page.kind === "offset" ? page.perPage : page.first;
}

function suggestedTitle(resource: ResourceDef): { field: string; reason: string } | undefined {
  const text = resource.fields.filter((field) => TEXT_TYPES.has(field.type));
  const named = text.find((field) => TITLE_NAMES.has(field.name.toLowerCase()));
  const email = resource.fields.find((field) => field.type === "email" && !field.nullable);
  if (named !== undefined)
    return named.nullable && email !== undefined
      ? {
          field: email.name,
          reason: `${named.name} may be empty while ${email.name} is always set`,
        }
      : undefined;
  const keys = new Set(resource.fields.map((field) => nameWords(field.name).join(" ")));
  const headline = text.find((field) => {
    const words = nameWords(field.name);
    const owner = words.slice(0, -1).join(" ");
    return (
      words.length > 1 &&
      TITLE_NAMES.has(words.at(-1) ?? "") &&
      !NAME_PARTS.has(words[0] ?? "") &&
      !keys.has(`${owner} id`) &&
      !field.nullable
    );
  });
  return headline === undefined
    ? undefined
    : { field: headline.name, reason: `${headline.name} names each row` };
}

function roleNote(name: string, found: ResourceStructure): string | undefined {
  if (found.role === "entity") return undefined;
  if (found.role === "child")
    return found.parent === undefined
      ? undefined
      : `${name} opens inside ${found.parent.resource}, not from the menu (${found.reason}).`;
  return `${name} is a ${found.role} resource (${found.reason}): ${PLACEMENT[found.role] ?? ""}.`;
}

type Relation = NonNullable<ResourceDef["relations"]>[number];

function matchedOnClient(relation: Relation, child: ResourceDef | undefined): boolean {
  if (relation.kind !== "hasMany" || relation.operationId !== undefined) return false;
  const key = child?.fields.find((field) => field.name === relation.foreignKey);
  return (
    key?.filterOps !== undefined &&
    !key.filterOps.includes("eq") &&
    key.filterParams?.eq === undefined
  );
}

function clientNotes(resource: ResourceDef, resources: readonly ResourceDef[]): string[] {
  return (resource.relations ?? []).flatMap((relation) => {
    const child = resources.find((candidate) => candidate.name === relation.resource);
    if (!matchedOnClient(relation, child)) return [];
    const { resource: name, foreignKey } = relation;
    return [
      `${resource.name} lists ${name} by ${foreignKey} on the client: the ${name} list declares no ${foreignKey} filter, so each record reads up to 20 pages of it.`,
    ];
  });
}

export function suggestedStructure(
  generated: Pick<Metadata, "resources" | "operations">,
  resolved: readonly ResourceDef[] = generated.resources,
): SuggestedStructure {
  const structure = resourceStructure(resolved);
  const resources: Record<string, StructureEntry> = {};
  const notes: string[] = [];
  const write = (name: string, part: StructureEntry) => {
    resources[name] = { ...resources[name], ...part };
  };
  for (const resource of generated.resources) {
    const found = structure[resource.name];
    if (found?.note !== undefined) notes.push(`${resource.name} is ${found.note}.`);
    if (found !== undefined && found.role !== "entity") {
      write(resource.name, {
        role: found.role,
        ...(found.parent !== undefined && { parent: found.parent }),
      });
      const note = roleNote(resource.name, found);
      if (note !== undefined) notes.push(note);
      if (found.role === "child" && !resource.operations.get)
        notes.push(
          `${resource.name} has no record route: its rows will not open, they show in place.`,
        );
    }
    const labels = resource.fields.filter((field) => UNIT_NAME.test(field.name));
    if (labels.length > 0)
      notes.push(
        `${resource.name} labels: ${labels.map((field) => `${field.name} → "${field.label}"`).join(", ")}.`,
      );
    notes.push(...clientNotes(resource, generated.resources));
    const title = suggestedTitle(resource);
    if (title !== undefined) {
      write(resource.name, { titleField: title.field });
      notes.push(`${resource.name} rows are titled by ${title.field}: ${title.reason}.`);
    }
    const paged = (resource.relations ?? []).flatMap((relation) => {
      const operation = generated.operations.find((op) => op.id === relation.operationId);
      const pageSize = relationPageSize(operation);
      return pageSize === undefined ? [] : [[relation.name, { pageSize }] as const];
    });
    if (paged.length > 0) {
      write(resource.name, { relations: Object.fromEntries(paged) });
      notes.push(
        `${resource.name} pages ${paged.map(([name, { pageSize }]) => `${name} by ${String(pageSize)}`).join(", ")}: the routes take page params.`,
      );
    }
  }
  return { resources, notes };
}

export function suggestedOverrides(generated: Metadata): ConfigOverrides {
  const resources: Record<string, StructureEntry & { views?: SavedViews }> = {
    ...suggestedStructure(generated).resources,
  };
  for (const resource of generated.resources) {
    if (!resource.operations.list) continue;
    const views = viewsFor(resource, declaredPageSize(resource, generated.operations));
    if (views.length) resources[resource.name] = { ...resources[resource.name], views };
  }
  return Object.keys(resources).length ? ({ resources } as ConfigOverrides) : {};
}

const BASE_SEGMENT = /^(?:api|v\d+(?:\.\d+)?)$/i;

function sentence(value: string): string {
  const text = words(value).toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function singular(value: string): string {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => pluralize.singular(word))
    .join(" ");
}

function namespaceOf(resource: Pick<ResourceDef, "path">): string | undefined {
  const segments = resource.path.split("/").filter(Boolean);
  const prefix = segments.slice(0, -1).filter((segment) => !BASE_SEGMENT.test(segment));
  return prefix.length > 0 ? prefix.join(" ") : undefined;
}

export function suggestedNavigation(
  generated: Pick<Metadata, "resources" | "operations">,
): { label: string; items: string[] }[] | undefined {
  const groups = new Map<string, { label: string; items: string[]; namespaced: boolean }>();
  const elsewhere = new Set<string>();
  const structure = resourceStructure(generated.resources);
  for (const resource of generated.resources) {
    const own = generated.operations.filter((operation) => operation.resource === resource.name);
    const listing = own.find((op) => op.method === "get" && op.path === resource.path);
    const tag = (listing?.tags.length ? listing : own.find((op) => op.tags.length > 0))?.tags[0];
    if (
      resource.kind === "report" ||
      resource.path.includes("{") ||
      (structure[resource.name]?.role ?? "entity") !== "entity"
    ) {
      if (tag !== undefined) elsewhere.add(tag);
      continue;
    }
    const namespace = namespaceOf(resource);
    const key = namespace === undefined ? tag : `/${namespace}`;
    if (key === undefined) continue;
    const group = groups.get(key) ?? {
      label: sentence(namespace ?? key),
      items: [],
      namespaced: namespace !== undefined,
    };
    groups.set(key, { ...group, items: [...group.items, resource.name] });
  }
  const kept = [...groups].flatMap(([key, group]) =>
    group.namespaced ||
    group.items.length > 1 ||
    (!elsewhere.has(key) && singular(group.label) !== singular(group.items.join(" ")))
      ? [group]
      : [],
  );
  if (groups.size < 2 || kept.length === 0) return undefined;
  return kept.map(({ label, items }) => ({ label, items }));
}

const GENERIC_NAMES = new Set([
  "admin",
  "api",
  "app",
  "backend",
  "client",
  "frontend",
  "laravel",
  "monorepo",
  "my-app",
  "project",
  "root",
  "server",
  "vite-project",
  "web",
  "workspace",
]);

async function packageName(root: string): Promise<string | undefined> {
  const pkg: unknown = await readFile(join(root, "package.json"), "utf8")
    .then((text): unknown => JSON.parse(text))
    .catch(() => undefined);
  if (typeof pkg !== "object" || pkg === null || !("name" in pkg) || typeof pkg.name !== "string")
    return undefined;
  const name = pkg.name.replace(/^@[^/]+\//, "");
  return GENERIC_NAMES.has(name.toLowerCase()) ? undefined : name;
}

async function repositoryName(root: string): Promise<string | undefined> {
  const result = await Promise.resolve(
    x("git", ["config", "--get", "remote.origin.url"], { nodeOptions: { cwd: root } }),
  ).catch(() => undefined);
  if (result === undefined || result.exitCode !== 0) return undefined;
  return result.stdout
    .trim()
    .replace(/\.git$/, "")
    .split(/[/:]/)
    .findLast(Boolean);
}

export async function projectBrand(root: string): Promise<{ name: string; logo?: string }> {
  const name = (await packageName(root)) ?? (await repositoryName(root)) ?? basename(root);
  const logos = await glob(
    [
      "{public,static,assets,src/assets,resources/images,web/public,frontend/public}/{logo,brand,logomark,icon}.{svg,png}",
      "{public,static}/favicon.svg",
    ],
    { cwd: root, onlyFiles: true },
  );
  const logo = logos.sort(
    (a, b) => Number(/favicon/.test(a)) - Number(/favicon/.test(b)) || a.length - b.length,
  )[0];
  return { name: words(name) || "Admin", ...(logo && { logo: join(root, logo) }) };
}
