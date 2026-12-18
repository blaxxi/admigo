import { kebabCase } from "es-toolkit/string";
import type { Violation } from "./shared.ts";

export const CRAWL_RULES: readonly string[] = [
  "http.client-error",
  "table.value-dropped",
  "nav.child-in-menu",
  "nav.monitor-as-table",
  "nav.orphan-page",
  "data.unfiltered-related",
];

export type ResourceRole = "entity" | "child" | "monitor" | "stats" | "reference";

export interface ResourceShape {
  readonly name: string;
  readonly role: ResourceRole;
  readonly list: boolean;
  readonly parent?: string;
}

export interface FailedRequest {
  readonly method: string;
  readonly url: string;
  readonly status: number;
}

export interface PageShape {
  readonly columns: number;
  readonly table: boolean;
  readonly stackedTexts?: number;
}

export interface RouteShape {
  readonly path: string;
  readonly wide?: PageShape;
  readonly phone?: PageShape;
}

export interface RelatedShape {
  readonly record: string;
  readonly relation: string;
  readonly rows: readonly string[];
}

export interface SiteMap {
  readonly baseUrl: string;
  readonly menu: readonly string[];
  readonly links: readonly string[];
  readonly resources: readonly ResourceShape[];
  readonly routes: readonly RouteShape[];
  readonly related?: readonly RelatedShape[];
}

export interface SiteFinding extends Violation {
  readonly route: string;
}

const NONE = { x: 0, y: 0, width: 0, height: 0 } as const;
const SHOWN_URL = 120;
const IGNORED_STATUS: ReadonlySet<number> = new Set([401]);
const GROUPED: ReadonlySet<ResourceRole> = new Set(["monitor", "stats"]);
const BROWSED: ReadonlySet<ResourceRole> = new Set(["entity", "reference"]);

function shownUrl(url: string, baseUrl: string): string {
  const parsed = new URL(url, baseUrl);
  const own = parsed.origin === new URL(baseUrl).origin;
  const text = `${own ? "" : parsed.origin}${parsed.pathname}${parsed.search}`;
  return text.length > SHOWN_URL ? `${text.slice(0, SHOWN_URL)}…` : text;
}

export function requestFindings(
  failed: readonly FailedRequest[],
  baseUrl: string,
): readonly Violation[] {
  const seen = new Set<string>();
  return failed.flatMap((request) => {
    if (request.status < 400 || IGNORED_STATUS.has(request.status)) return [];
    const message = `${request.method} ${shownUrl(request.url, baseUrl)} answered ${String(request.status)}`;
    if (seen.has(message)) return [];
    seen.add(message);
    return [{ rule: "http.client-error", message, selector: "", rect: NONE }];
  });
}

function resourceOf(path: string, baseUrl: string): string | undefined {
  const base = new URL(baseUrl).pathname.replace(/\/?$/u, "/");
  const pathname = new URL(path, baseUrl).pathname;
  if (!pathname.startsWith(base)) return undefined;
  const [segment] = pathname.slice(base.length).split("/");
  return segment === undefined || segment === "" ? undefined : decodeURIComponent(segment);
}

function resourceNamer(site: SiteMap): (path: string) => string | undefined {
  const bySegment = new Map(
    site.resources.flatMap((resource) => [
      [kebabCase(resource.name), resource.name],
      [resource.name, resource.name],
    ]),
  );
  return (path) => {
    const segment = resourceOf(path, site.baseUrl);
    return segment === undefined ? undefined : (bySegment.get(segment) ?? segment);
  };
}

function finding(rule: string, route: string, message: string): SiteFinding {
  return { rule, route, message, selector: "", rect: NONE };
}

function menuFindings(site: SiteMap, byName: ReadonlyMap<string, ResourceShape>): SiteFinding[] {
  const nameOf = resourceNamer(site);
  const listed = new Set(site.menu.flatMap((path) => nameOf(path) ?? []));
  return [...listed].flatMap((name) => {
    const resource = byName.get(name);
    if (resource === undefined) return [];
    if (resource.role === "child")
      return [
        finding(
          "nav.child-in-menu",
          "/",
          `"${name}" belongs inside ${resource.parent === undefined ? "its parent" : `"${resource.parent}"`} but is a menu entry`,
        ),
      ];
    const shape = site.routes.find((route) => nameOf(route.path) === name);
    if (GROUPED.has(resource.role) && shape?.wide?.table === true)
      return [
        finding(
          "nav.monitor-as-table",
          shape.path,
          `"${name}" is a ${resource.role} resource shown as a table from its own menu entry`,
        ),
      ];
    return [];
  });
}

function orphanFindings(site: SiteMap): SiteFinding[] {
  const nameOf = resourceNamer(site);
  const reached = new Set([...site.menu, ...site.links].flatMap((path) => nameOf(path) ?? []));
  return site.resources
    .filter(
      (resource) => resource.list && BROWSED.has(resource.role) && !reached.has(resource.name),
    )
    .map((resource) =>
      finding(
        "nav.orphan-page",
        "/",
        `"${resource.name}" has a list page, but no menu entry, hub or link leads to it`,
      ),
    );
}

function droppedFindings(site: SiteMap): SiteFinding[] {
  return site.routes.flatMap((route) =>
    route.wide?.columns === 2 && route.phone?.stackedTexts === 1
      ? [
          finding(
            "table.value-dropped",
            route.path,
            "The two-column table keeps only its labels on a phone and drops the values",
          ),
        ]
      : [],
  );
}

function unfilteredFindings(site: SiteMap): SiteFinding[] {
  const lists = new Map<string, RelatedShape[]>();
  for (const shape of site.related ?? []) {
    const owner = resourceOf(shape.record, site.baseUrl);
    if (owner === undefined) continue;
    const key = JSON.stringify([owner, shape.relation]);
    lists.set(key, [...(lists.get(key) ?? []), shape]);
  }
  return [...lists.values()].flatMap((shapes) => {
    const holders = new Map<string, Set<string>>();
    for (const shape of shapes)
      for (const row of shape.rows)
        holders.set(row, (holders.get(row) ?? new Set()).add(shape.record));
    const shared = [...holders].filter(([, records]) => records.size > 1);
    const records = [...new Set(shared.flatMap(([, held]) => [...held]))].sort();
    const [first] = records;
    const relation = shapes[0]?.relation;
    if (first === undefined || relation === undefined) return [];
    return [
      finding(
        "data.unfiltered-related",
        first,
        `"${relation}" shows the same ${shared.length === 1 ? "row" : `${String(shared.length)} rows`} on ${records.join(", ")}: each row belongs to one record, so the list ignores its record or links them by a value the records share`,
      ),
    ];
  });
}

export function siteFindings(site: SiteMap): readonly SiteFinding[] {
  const byName = new Map(site.resources.map((resource) => [resource.name, resource]));
  return [
    ...(site.resources.length === 0
      ? []
      : [...menuFindings(site, byName), ...orphanFindings(site)]),
    ...droppedFindings(site),
    ...unfilteredFindings(site),
  ];
}
