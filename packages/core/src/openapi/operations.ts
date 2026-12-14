import type { Writable } from "type-fest";
import { withEncoding } from "./file-accept.js";
import type { OperationDef, OperationParam, ParamStyle, FieldDef } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { sentenceCase } from "../primitives/name.js";
import { singularName } from "../internal/words.js";
import { normalizedPath, pathParams, segmentsOf } from "./collections.js";
import { paramField, routeKey } from "./route-keys.js";
import { buildField } from "./fields.js";
import { isJsonMediaType, mediaTypeOf } from "../internal/media-type.js";
import { dig, flattenSchema, resolveSchema, stringsOf } from "./refs.js";
import type { Schema } from "./refs.js";

type Method = OperationDef["method"];
type ParamLocation = OperationParam["in"];

const METHODS: Method[] = ["get", "post", "put", "patch", "delete"];
const PARAM_LOCATIONS: readonly ParamLocation[] = ["path", "query", "header"];
const PARAM_STYLES: readonly ParamStyle[] = [
  "form",
  "spaceDelimited",
  "pipeDelimited",
  "deepObject",
];
const TRANSPORT_HEADERS = new Set(["accept", "content-type", "authorization"]);

export interface RawParam {
  name: string;
  location: ParamLocation;
  required: boolean;
  style: ParamStyle | undefined;
  explode: boolean | undefined;
  schema: unknown;
  description: unknown;
  source: Schema;
}

function isParamLocation(value: unknown): value is ParamLocation {
  return PARAM_LOCATIONS.some((location) => location === value);
}

function isParamStyle(value: unknown): value is ParamStyle {
  return PARAM_STYLES.some((style) => style === value);
}

function isTransportHeader(name: string, location: ParamLocation): boolean {
  return location === "header" && TRANSPORT_HEADERS.has(name.toLowerCase());
}

function rawParam(spec: unknown, value: unknown): RawParam | undefined {
  const param = resolveSchema(spec, value);
  if (param === undefined) return undefined;
  const name = param["name"];
  const location = param["in"];
  if (typeof name !== "string" || !isParamLocation(location)) return undefined;
  if (isTransportHeader(name, location)) return undefined;
  const style = param["style"];
  const explode = param["explode"];
  return {
    name,
    location,
    required: location === "path" || param["required"] === true,
    style: isParamStyle(style) ? style : undefined,
    explode: typeof explode === "boolean" ? explode : undefined,
    schema: param["schema"],
    description: param["description"],
    source: param,
  };
}

export function mergedParams(spec: unknown, pathItem: Schema, operation: Schema): RawParam[] {
  const merged = new Map<string, RawParam>();
  for (const source of [pathItem["parameters"], operation["parameters"]]) {
    if (!Array.isArray(source)) continue;
    for (const value of source) {
      const param = rawParam(spec, value);
      if (param !== undefined) merged.set(`${param.location}:${param.name}`, param);
    }
  }
  return [...merged.values()];
}

function buildParam(
  spec: unknown,
  raw: RawParam,
  resourceNames: string[],
  refResources: Map<string, string>,
): OperationParam {
  const built = buildField(
    spec,
    raw.name,
    raw.schema,
    raw.required ? [raw.name] : [],
    resourceNames,
    refResources,
  );
  const fallback = typeof raw.description === "string" ? raw.description : undefined;
  const description = built.description ?? fallback;
  const field = description === undefined ? built : { ...built, description };
  return {
    name: raw.name,
    in: raw.location,
    required: raw.required,
    ...(raw.style !== undefined && { style: raw.style }),
    ...(raw.explode !== undefined && { explode: raw.explode }),
    field,
  };
}

function bodyFields(
  spec: unknown,
  schema: unknown,
  resourceNames: string[],
  refResources: Map<string, string>,
): FieldDef[] {
  const shape = flattenSchema(spec, schema);
  const properties = dig(shape, "properties");
  if (!isRecord(properties)) return [];
  const required = stringsOf(dig(shape, "required"));
  return Object.entries(properties).map(([name, raw]) =>
    buildField(spec, name, raw, required, resourceNames, refResources),
  );
}

function unionFields(content: Schema, byType: Record<string, FieldDef[]>): FieldDef[] {
  const union = new Map<string, FieldDef>();
  for (const contentType of Object.keys(content)) {
    for (const field of byType[contentType] ?? []) {
      if (!union.has(field.name) || isJsonMediaType(contentType)) {
        union.set(field.name, field);
      }
    }
  }
  return [...union.values()];
}

function buildBody(
  spec: unknown,
  operation: Schema,
  resourceNames: string[],
  refResources: Map<string, string>,
): OperationDef["body"] {
  const body = resolveSchema(spec, operation["requestBody"]);
  const content = body?.["content"];
  if (body === undefined || !isRecord(content)) return undefined;
  const fieldsByContentType: Record<string, FieldDef[]> = {};
  for (const [contentType, media] of Object.entries(content)) {
    const schema = dig(media, "schema");
    fieldsByContentType[contentType] = withEncoding(
      bodyFields(spec, schema, resourceNames, refResources),
      dig(media, "encoding"),
    );
  }
  return {
    contentTypes: Object.keys(content),
    fields: unionFields(content, fieldsByContentType),
    fieldsByContentType,
    required: body["required"] === true,
  };
}

export interface OperationRoute {
  readonly name: string;
  readonly path: string;
  readonly itemParam?: string;
  readonly idField: string;
  readonly fields: readonly FieldDef[];
}

interface Ownership {
  readonly route?: OperationRoute;
  readonly scope: OperationDef["scope"];
  readonly item: boolean;
}

function longest(routes: readonly OperationRoute[]): OperationRoute | undefined {
  return routes.reduce<OperationRoute | undefined>(
    (best, route) => (best === undefined || route.path.length > best.path.length ? route : best),
    undefined,
  );
}

function ownerOf(path: string, routes: readonly OperationRoute[]): Ownership {
  const params = pathParams(path);
  const normalized = normalizedPath(path);
  if (params.length === 0) {
    const route = longest(
      routes.filter(
        (r) =>
          pathParams(r.path).length === 0 && (path === r.path || path.startsWith(`${r.path}/`)),
      ),
    );
    return route === undefined
      ? { scope: "other", item: false }
      : { route, scope: "collection", item: false };
  }
  const last = params.at(-1);
  const within = (r: OperationRoute) =>
    normalized.startsWith(`${normalizedPath(r.path)}/`) &&
    pathParams(r.path).every((param) => params.includes(param));
  const own = longest(routes.filter((r) => r.itemParam === last && within(r)));
  if (own !== undefined)
    return {
      route: own,
      scope: "member",
      item: normalized === `${normalizedPath(own.path)}/{}`,
    };
  const segments = segmentsOf(path);
  const alias =
    params.length === 1
      ? routes.find(
          (r) =>
            r.itemParam === last &&
            segmentsOf(r.path).at(-1) === segments[segments.indexOf(`{${last ?? ""}}`) - 1],
        )
      : undefined;
  if (alias !== undefined) return { route: alias, scope: "member", item: false };
  const parent = longest(
    routes.filter(
      (r) =>
        r.itemParam !== undefined &&
        within(r) &&
        params[pathParams(r.path).length] === r.itemParam &&
        normalized.startsWith(`${normalizedPath(r.path)}/{}/`),
    ),
  );
  return parent === undefined
    ? { scope: "other", item: false }
    : { route: parent, scope: "member", item: false };
}

function crudOf(
  method: Method,
  path: string,
  ownership: Ownership,
  pathItem: Schema,
): OperationDef["crud"] {
  const route = ownership.route;
  if (route === undefined) return undefined;
  if (path === route.path) {
    if (method === "get") return "list";
    return method === "post" ? "create" : undefined;
  }
  if (!ownership.item) return undefined;
  if (method === "get") return "get";
  if (method === "put" || method === "patch") return "update";
  if (method === "post" && !isRecord(pathItem["put"]) && !isRecord(pathItem["patch"]))
    return "update";
  return method === "delete" ? "delete" : undefined;
}

function keyOf(param: RawParam, route: OperationRoute, own: boolean): string | undefined {
  const word = routeKey(param.description);
  if (own) {
    if (word !== undefined && word !== route.idField && route.fields.some((f) => f.name === word))
      return word;
    return undefined;
  }
  return paramField(param.name, param.description, route.fields);
}

const GENERIC_VERBS: Readonly<Record<string, string>> = {
  store: "create",
  create: "create",
  index: "list",
  list: "list",
  show: "view",
  update: "update",
  destroy: "delete",
  delete: "delete",
};

function commonLead(ids: readonly string[]): number {
  const spaced = ids.filter((id) => id.includes(" ")).map((id) => id.split(/\s+/));
  if (spaced.length < 2) return 0;
  let lead = 0;
  while (spaced.every((words) => words.length > lead + 1 && words[lead] === spaced[0]?.[lead]))
    lead++;
  return lead;
}

function verbFirst(words: readonly string[]): string {
  const lower = words.map((word) => word.toLowerCase());
  const last = lower.at(-1) ?? "";
  const verb = GENERIC_VERBS[last];
  const rest = lower.slice(0, -1);
  const object = rest.length === 0 ? "" : ` ${singularName(rest.join(" "))}`;
  return sentenceCase(`${verb ?? last}${object}`);
}

function idLabel(operationId: string, lead: number, route: OperationRoute | undefined): string {
  if (operationId.includes(" ")) {
    const owned = new Set(
      (route?.name ?? "")
        .split("-")
        .flatMap((word) => [word, singularName(word)])
        .map((word) => word.toLowerCase()),
    );
    const words = operationId
      .split(/\s+/)
      .slice(lead)
      .filter((word) => !owned.has(word.toLowerCase()));
    return verbFirst(words.length === 0 ? operationId.split(/\s+/).slice(-1) : words);
  }
  const segments = operationId.split(".").filter(Boolean);
  const last = segments.at(-1) ?? operationId;
  const previous = segments.at(-2);
  if (GENERIC_VERBS[last] !== undefined && previous !== undefined && segments.length > 2)
    return verbFirst([previous.replaceAll("-", " "), last]);
  return sentenceCase(last);
}

const DESTRUCTIVE_TEXT = /\birreversible\b|cannot be undone|\bpermanently\b/i;
const CONFIRM_TEXT = /\b(?:paid|billable|charges?|costs? money)\b/i;

const SUCCESS = /^2\d\d$/;

function answersWithFile(operation: Schema): boolean {
  const responses = operation["responses"];
  if (typeof responses !== "object" || responses === null) return false;
  const types = Object.entries(responses).flatMap(([status, response]) => {
    if (!SUCCESS.test(status)) return [];
    const content = dig(response, "content");
    return typeof content === "object" && content !== null ? Object.keys(content) : [];
  });
  return (
    types.length > 0 &&
    types.every((type) => {
      const media = mediaTypeOf(type);
      return !isJsonMediaType(media) && !media.startsWith("text/plain");
    })
  );
}

function cautionOf(operation: Schema): OperationDef["caution"] {
  const declared = operation["x-admigo-caution"];
  if (declared === "destructive" || declared === "confirm") return declared;
  const text = ["summary", "description"]
    .map((key) => operation[key])
    .filter((value): value is string => typeof value === "string")
    .join(" ");
  if (DESTRUCTIVE_TEXT.test(text)) return "destructive";
  return CONFIRM_TEXT.test(text) ? "confirm" : undefined;
}

export function operationIdOf(operation: unknown, method: string, path: string): string {
  const id = dig(operation, "operationId");
  return typeof id === "string" ? id : `${method} ${path}`;
}

export function requestFields(
  spec: unknown,
  operation: Schema,
  resourceNames: string[],
  refResources: Map<string, string>,
): readonly FieldDef[] | undefined {
  const body = buildBody(spec, operation, resourceNames, refResources);
  return body === undefined || body.fields.length === 0 ? undefined : body.fields;
}

export function collectOperations(
  spec: unknown,
  routes: readonly OperationRoute[],
  refResources: Map<string, string> = new Map(),
  warn: (message: string) => void = () => undefined,
  carried: (path: string) => boolean = () => false,
): OperationDef[] {
  const paths = dig(spec, "paths");
  if (!isRecord(paths)) return [];
  const resourceNames = routes.map((r) => r.name);
  const ids = Object.values(paths).flatMap((item) =>
    METHODS.flatMap((method) => {
      const id = dig(item, method, "operationId");
      return typeof id === "string" ? [id] : [];
    }),
  );
  const lead = commonLead(ids);
  const seen = new Set<string>();
  const operations: OperationDef[] = [];
  for (const [path, pathItem] of Object.entries(paths)) {
    if (!isRecord(pathItem)) continue;
    for (const method of METHODS) {
      const operation = pathItem[method];
      if (!isRecord(operation)) continue;
      const id = operationIdOf(operation, method, path);
      if (seen.has(id)) continue;
      seen.add(id);
      const operationId =
        typeof operation["operationId"] === "string" ? operation["operationId"] : undefined;
      const summary = typeof operation["summary"] === "string" ? operation["summary"] : undefined;
      const ownership = ownerOf(path, routes);
      const route = ownership.route;
      const raws = mergedParams(spec, pathItem, operation);
      const unresolved: string[] = [];
      const def: Writable<OperationDef> = {
        id,
        method,
        path,
        label:
          operationId === undefined
            ? (summary ?? `${method.toUpperCase()} ${path}`)
            : idLabel(operationId, lead, route),
        tags: stringsOf(operation["tags"]),
        params: raws.map((raw) => {
          const param = buildParam(spec, raw, resourceNames, refResources);
          if (route === undefined || raw.location !== "path") return param;
          const own = ownership.scope === "member" && raw.name === route.itemParam;
          const key = keyOf(raw, route, own);
          if (key !== undefined) return { ...param, key };
          if (!own && !pathParams(route.path).includes(raw.name)) unresolved.push(raw.name);
          return param;
        }),
        scope: ownership.scope,
      };
      if (summary !== undefined) def.summary = summary;
      const caution = cautionOf(operation);
      if (caution !== undefined) def.caution = caution;
      if (method === "get" && answersWithFile(operation)) def.download = true;
      const body = buildBody(spec, operation, resourceNames, refResources);
      if (body !== undefined) def.body = body;
      if (route !== undefined) def.resource = route.name;
      const crud = crudOf(method, path, ownership, pathItem);
      if (crud !== undefined) def.crud = crud;
      if (unresolved.length > 0 && method !== "get" && !carried(path)) {
        warn(
          `${method.toUpperCase()} ${path}: rows of "${route?.name ?? ""}" carry no ${unresolved.map((name) => `{${name}}`).join(", ")}; not shown as an action`,
        );
      }
      operations.push(def);
    }
  }
  return operations;
}
