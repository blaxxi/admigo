import type { ResourceDef } from "@admigo/core";
import { resourceConcepts } from "@/entities/resource";
import type { ReactNode } from "react";
import type {
  NavGroupName,
  NavigationGroup,
  NavigationHub,
  NavigationItem,
  NavigationTarget,
  PageNav,
  ResourceIconName,
} from "@/shared/config";

interface LeafNames {
  readonly label?: string;
  readonly title?: string;
}

export type NavLeaf =
  | (LeafNames & {
      readonly kind: "resource";
      readonly def: ResourceDef;
      readonly views?: boolean;
    })
  | (LeafNames & { readonly kind: "page"; readonly page: PageNav });

export interface NavHub {
  readonly kind: "hub";
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  readonly leaves: readonly NavLeaf[];
  readonly views: boolean;
  readonly describe?: (count: number) => string;
}

export type NavEntry = NavLeaf | NavHub;

export interface NavStructure {
  readonly status?: PageNav;
  readonly data?: string;
}

const STATUS_ROLES: ReadonlySet<string> = new Set(["monitor", "stats"]);
const DATA_HUB_MIN = 2;

interface Folded {
  readonly listed: readonly ResourceDef[];
  readonly extra: readonly NavEntry[];
}

function fold(defs: readonly ResourceDef[], structure: NavStructure): Folded {
  const { status, data } = structure;
  const shown = defs.filter((def) => def.role !== "child");
  const monitors =
    status === undefined ? [] : shown.filter((def) => STATUS_ROLES.has(def.role ?? ""));
  const references = shown.filter((def) => def.role === "reference");
  const hubbed = data !== undefined && references.length >= DATA_HUB_MIN ? references : [];
  const folded = new Set([...monitors, ...hubbed]);
  return {
    listed: shown.filter((def) => !folded.has(def)),
    extra: [
      ...(status === undefined || monitors.length === 0
        ? []
        : [
            {
              kind: "page" as const,
              page: status,
              ...(status.label === undefined ? {} : { label: status.label }),
            },
          ]),
      ...(data === undefined || hubbed.length === 0
        ? []
        : [
            {
              kind: "hub" as const,
              id: `hub:${data}`,
              label: data,
              leaves: hubbed.map((def): NavLeaf => ({ kind: "resource", def })),
              views: false,
            },
          ]),
    ],
  };
}

function entryDefs(entries: readonly NavEntry[]): readonly ResourceDef[] {
  return navLeaves(entries).flatMap((leaf) => (leaf.kind === "resource" ? [leaf.def] : []));
}

export interface NavGroup {
  readonly id: string;
  readonly concept?: NavGroupName;
  readonly label?: string;
  readonly items: readonly ResourceDef[];
  readonly pages?: readonly PageNav[];
  readonly entries: readonly NavEntry[];
}

function resourceEntries(defs: readonly ResourceDef[]): readonly NavEntry[] {
  return defs.map((def) => ({ kind: "resource", def }));
}

function isHub(item: NavigationItem): item is NavigationHub {
  return typeof item === "object" && "items" in item;
}

function targetName(target: NavigationTarget): string {
  if (typeof target === "string") return target;
  return "resource" in target ? target.resource : target.path;
}

function names(target: NavigationTarget): LeafNames {
  if (typeof target === "string") return {};
  return {
    ...(target.label === undefined ? {} : { label: target.label }),
    ...(target.title === undefined ? {} : { title: target.title }),
  };
}

function leavesOf(
  target: NavigationTarget,
  defs: readonly ResourceDef[],
  pages: readonly PageNav[],
): readonly NavLeaf[] {
  const name = targetName(target);
  const own = names(target);
  const views = typeof target === "object" && "resource" in target ? target.views : undefined;
  return [
    ...defs
      .filter((def) => def.name === name)
      .map((def): NavLeaf => ({
        kind: "resource",
        def,
        ...own,
        ...(views === undefined ? {} : { views }),
      })),
    ...pages
      .filter((page) => page.path === name && (page.label ?? own.label) !== undefined)
      .map((page): NavLeaf => ({ kind: "page", page, ...own })),
  ];
}

function listedEntries(
  items: readonly NavigationItem[],
  defs: readonly ResourceDef[],
  pages: readonly PageNav[],
): readonly NavEntry[] {
  return items.flatMap((item): readonly NavEntry[] => {
    if (!isHub(item)) return leavesOf(item, defs, pages);
    const leaves = item.items.flatMap((target) => leavesOf(target, defs, pages));
    if (leaves.length === 0) return [];
    return [
      {
        kind: "hub",
        id: `hub:${item.label}`,
        label: item.label,
        ...(item.icon === undefined ? {} : { icon: item.icon }),
        leaves,
        views: item.views ?? true,
        ...(item.describe === undefined ? {} : { describe: item.describe }),
      },
    ];
  });
}

export function navLeaves(entries: readonly NavEntry[]): readonly NavLeaf[] {
  return entries.flatMap((entry) => (entry.kind === "hub" ? entry.leaves : [entry]));
}

function placedNames(navigation: readonly NavigationGroup[]): ReadonlySet<string> {
  return new Set(
    navigation.flatMap((group) =>
      group.items.flatMap((item) =>
        isHub(item) ? item.items.map(targetName) : [targetName(item)],
      ),
    ),
  );
}

const GROUP_OF: Readonly<Partial<Record<ResourceIconName, NavGroupName>>> = {
  task: "work",
  project: "work",
  comment: "work",
  activity: "work",
  calendar: "work",
  file: "work",
  member: "team",
  people: "team",
  invitation: "team",
  organization: "team",
  plan: "billing",
  usage: "billing",
  payment: "billing",
  order: "sales",
  customer: "sales",
  product: "catalog",
  category: "catalog",
  key: "developers",
  job: "developers",
  vehicle: "fleet",
  driver: "fleet",
  depot: "fleet",
  maintenance: "fleet",
  trip: "logistics",
  route: "logistics",
  stop: "logistics",
  shipment: "logistics",
  region: "logistics",
  incident: "monitoring",
  notification: "monitoring",
  tag: "settings",
  image: "catalog",
  color: "catalog",
  network: "developers",
  server: "developers",
  security: "monitoring",
};

const RECORDS: NavGroupName = "records";
const SYSTEM: NavGroupName = "system";
const TRAILING: readonly NavGroupName[] = ["settings", "developers", RECORDS, "system"];

function groupOf(def: ResourceDef, catalog: boolean): NavGroupName {
  for (const concept of resourceConcepts(def)) {
    if (concept === "tag") return catalog ? "catalog" : "settings";
    const group = GROUP_OF[concept];
    if (group !== undefined) return group;
  }
  return RECORDS;
}

function configured(
  defs: readonly ResourceDef[],
  navigation: readonly NavigationGroup[],
  pages: readonly PageNav[],
  role: string | undefined,
  structure: NavStructure,
): readonly NavGroup[] {
  const placed = placedNames(navigation);
  const shown = navigation.filter(
    (group) => group.roles === undefined || (role !== undefined && group.roles.includes(role)),
  );
  const groups: NavGroup[] = shown.map((group, index) => {
    const entries = listedEntries(group.items, defs, pages);
    const leaves = navLeaves(entries);
    return {
      id: `config:${String(index)}`,
      label: group.label,
      items: leaves.flatMap((leaf) => (leaf.kind === "resource" ? [leaf.def] : [])),
      pages: leaves.flatMap((leaf) => (leaf.kind === "page" ? [leaf.page] : [])),
      entries,
    };
  });
  const { listed, extra } = fold(
    defs.filter((def) => !placed.has(def.name)),
    structure,
  );
  const entries = resourceEntries(listed);
  return [
    ...groups,
    { id: RECORDS, concept: RECORDS, items: entryDefs(entries), entries },
    { id: SYSTEM, concept: SYSTEM, items: entryDefs(extra), entries: extra },
  ].filter((group) => group.entries.length > 0);
}

export function topPages(
  pages: readonly PageNav[],
  navigation: readonly NavigationGroup[] | undefined,
): readonly PageNav[] {
  const placed = placedNames(navigation ?? []);
  return pages.filter((page) => page.label !== undefined && !placed.has(page.path));
}

const MENU_BUDGET = 9;

export function navGroups(
  defs: readonly ResourceDef[],
  navigation?: readonly NavigationGroup[],
  pages: readonly PageNav[] = [],
  role?: string,
  structure: NavStructure = {},
): readonly NavGroup[] {
  if (navigation !== undefined) return configured(defs, navigation, pages, role, structure);
  const { listed, extra } = fold(defs, structure);
  const catalog = listed.some((def) => resourceConcepts(def).includes("product"));
  const groups = new Map<NavGroupName, NavEntry[]>();
  const add = (name: NavGroupName, entry: NavEntry) =>
    groups.set(name, [...(groups.get(name) ?? []), entry]);
  for (const def of listed) add(groupOf(def, catalog), { kind: "resource", def });
  for (const entry of extra) add(SYSTEM, entry);
  if (groups.size === 1) {
    const entries = [...groups.values()].flat();
    return [{ id: RECORDS, concept: RECORDS, items: entryDefs(entries), entries }];
  }
  const last = (name: NavGroupName) => (TRAILING.includes(name) ? 1 : 0);
  const sorted = [...groups.entries()].sort(([left], [right]) => last(left) - last(right));
  const total = sorted.reduce((sum, [, entries]) => sum + entries.length, 0);
  const lone =
    total > MENU_BUDGET
      ? sorted.filter(
          ([concept, entries]) => concept !== RECORDS && concept !== SYSTEM && entries.length === 1,
        )
      : [];
  const kept = sorted.filter(
    ([concept]) =>
      concept !== RECORDS && concept !== SYSTEM && !lone.some(([name]) => name === concept),
  );
  const rest = [...lone.flatMap(([, entries]) => entries), ...(groups.get(RECORDS) ?? [])];
  const system = groups.get(SYSTEM) ?? [];
  return [
    ...kept,
    ...(rest.length === 0 ? [] : [[RECORDS, rest] as const]),
    ...(system.length === 0 ? [] : [[SYSTEM, system] as const]),
  ].map(([concept, entries]) => ({ id: concept, concept, items: entryDefs(entries), entries }));
}

export interface NavSpot {
  readonly leaf: NavLeaf;
  readonly hub?: NavHub;
}

export function navSpot(
  groups: readonly NavGroup[],
  here: { readonly resource?: string; readonly page?: string },
): NavSpot | undefined {
  const spots = groups.flatMap((group) =>
    group.entries.flatMap((entry): readonly NavSpot[] =>
      entry.kind === "hub" ? entry.leaves.map((leaf) => ({ leaf, hub: entry })) : [{ leaf: entry }],
    ),
  );
  return (
    spots.find(({ leaf }) => leaf.kind === "page" && leaf.page.path === here.page) ??
    (here.page === undefined
      ? spots.find(({ leaf }) => leaf.kind === "resource" && leaf.def.name === here.resource)
      : undefined)
  );
}
