import { isRecord } from "../primitives/value.js";
import { singularName } from "../internal/words.js";
import { dig, flattenSchema, resolveSchema, unwrapNullable } from "./refs.js";
import type { Schema } from "./refs.js";

const PARAM = /^\{([^/{}]+)\}$/;
const SUCCESS_CODE = /^2\d\d$/;
const FALLBACK_CODES = ["2XX", "default"];
const TOTAL_PATHS = ["total", "meta.total", "meta.pagination.total", "pagination.total"];
const NEXT_CURSOR_PATHS = ["nextCursor", "next_cursor"].flatMap((name) => [
  name,
  `meta.${name}`,
  `pagination.${name}`,
  `meta.pagination.${name}`,
]);

export interface ListShape {
  readonly items?: string;
  readonly rowSchema: unknown;
  readonly total?: string;
  readonly nextCursor?: string;
  readonly siblings: readonly { readonly key: string; readonly rowSchema: unknown }[];
  readonly entries?: boolean;
}

const ENTRY_KEY = "key";

function entryRows(spec: unknown, schema: unknown): Schema | undefined {
  const flattened = flattenSchema(spec, schema);
  const values = flattenSchema(spec, flattened?.["additionalProperties"]);
  const properties = dig(values, "properties");
  if (isRecord(dig(flattened, "properties")) || !isRecord(properties)) return undefined;
  const required = dig(values, "required");
  return {
    type: "object",
    properties: { [ENTRY_KEY]: { type: "string" }, ...properties },
    required: [ENTRY_KEY, ...(Array.isArray(required) ? required : [])],
  };
}

export interface Collection {
  readonly name: string;
  readonly segment: string;
  readonly path: string;
  readonly pathItem: Schema;
  readonly shape: ListShape;
  readonly itemParam?: string;
  readonly itemPath?: string;
  readonly parent?: Collection;
}

export function segmentsOf(path: string): string[] {
  return path.split("/").filter(Boolean);
}

export function paramOf(segment: string | undefined): string | undefined {
  return segment === undefined ? undefined : PARAM.exec(segment)?.[1];
}

export function pathParams(path: string): string[] {
  return segmentsOf(path).flatMap((segment) => paramOf(segment) ?? []);
}

export function normalizedPath(path: string): string {
  return `/${segmentsOf(path)
    .map((segment) => (paramOf(segment) === undefined ? segment : "{}"))
    .join("/")}`;
}

function responseCodes(responses: unknown): string[] {
  if (!isRecord(responses)) return [];
  const exact = Object.keys(responses)
    .filter((code) => SUCCESS_CODE.test(code))
    .sort();
  return [...exact, ...FALLBACK_CODES];
}

export function responseSchema(spec: unknown, operation: unknown): unknown {
  const responses = dig(operation, "responses");
  for (const code of responseCodes(responses)) {
    const response = resolveSchema(spec, dig(responses, code));
    const content = dig(response, "content");
    if (!isRecord(content)) continue;
    const media = content["application/json"] ?? Object.values(content)[0];
    const schema = dig(media, "schema");
    if (schema !== undefined) return schema;
  }
  return undefined;
}

export function unwrapEnvelope(spec: unknown, schema: unknown, envelopeKey: string): unknown {
  const properties = dig(flattenSchema(spec, schema), "properties");
  if (isRecord(properties) && Object.hasOwn(properties, envelopeKey)) {
    const data = flattenSchema(spec, properties[envelopeKey]);
    const inner = data === undefined ? undefined : unwrapNullable(data).schema;
    if (inner !== undefined && inner["type"] !== "array") return properties[envelopeKey];
  }
  return schema;
}

function arraySchema(spec: unknown, schema: unknown): Schema | undefined {
  const flattened = flattenSchema(spec, schema);
  if (flattened === undefined) return undefined;
  const { schema: inner } = unwrapNullable(flattened);
  return inner["type"] === "array" ? inner : undefined;
}

function leafType(spec: unknown, schema: unknown, path: readonly string[]): unknown {
  let current = flattenSchema(spec, schema);
  for (const key of path) {
    const next = dig(current, "properties", key);
    current = next === undefined ? undefined : flattenSchema(spec, next);
    if (current === undefined) return undefined;
  }
  return unwrapNullable(current ?? {}).schema["type"];
}

function hasInteger(spec: unknown, schema: unknown, path: readonly string[]): boolean {
  const type = leafType(spec, schema, path);
  return type === "integer" || type === "number";
}

export function listShape(
  spec: unknown,
  schema: unknown,
  envelopeKey: string,
): ListShape | undefined {
  const root = arraySchema(spec, schema);
  if (root !== undefined) return { items: "", rowSchema: root["items"], siblings: [] };
  const entries = entryRows(spec, schema);
  if (entries !== undefined) return { items: "", rowSchema: entries, siblings: [], entries: true };
  const properties = dig(flattenSchema(spec, schema), "properties");
  if (!isRecord(properties)) return undefined;
  const arrays = Object.entries(properties).flatMap(([key, value]) => {
    const array = arraySchema(spec, value);
    return array === undefined ? [] : [{ key, rowSchema: array["items"] }];
  });
  const main =
    arrays.find((entry) => entry.key === envelopeKey) ??
    (arrays.length === 1 ? arrays[0] : undefined);
  if (main === undefined) return undefined;
  const total = TOTAL_PATHS.find((path) => hasInteger(spec, schema, path.split(".")));
  const nextCursor = NEXT_CURSOR_PATHS.find(
    (path) => leafType(spec, schema, path.split(".")) === "string",
  );
  return {
    items: main.key,
    rowSchema: main.rowSchema,
    ...(total !== undefined && { total }),
    ...(nextCursor !== undefined && { nextCursor }),
    siblings: arrays.filter((entry) => entry !== main),
  };
}

function untypedPage(spec: unknown, schema: unknown, envelopeKey: string): ListShape | undefined {
  const properties = dig(flattenSchema(spec, schema), "properties");
  if (!isRecord(properties) || !Object.hasOwn(properties, envelopeKey)) return undefined;
  if (isRecord(dig(flattenSchema(spec, properties[envelopeKey]), "properties"))) return undefined;
  const total = TOTAL_PATHS.find((path) => leafType(spec, schema, path.split(".")) !== undefined);
  return {
    items: envelopeKey,
    rowSchema: undefined,
    ...(total !== undefined && { total }),
    siblings: [],
  };
}

function itemRoute(paths: Schema, path: string): { param?: string; path?: string } {
  const prefix = `${normalizedPath(path)}/{}`;
  let found: { param?: string; path?: string } = {};
  for (const other of Object.keys(paths)) {
    const normalized = normalizedPath(other);
    if (normalized !== prefix && !normalized.startsWith(`${prefix}/`)) continue;
    const param = paramOf(segmentsOf(other)[segmentsOf(path).length]);
    if (param === undefined) continue;
    if (normalized === prefix && isRecord(dig(paths, other, "get"))) return { param, path: other };
    if (normalized === prefix) found = { param, path: other };
    else found = found.param === undefined ? { param } : found;
  }
  return found;
}

function hasIdentity(spec: unknown, rowSchema: unknown): boolean {
  const properties = dig(flattenSchema(spec, rowSchema), "properties");
  return isRecord(properties) && Object.hasOwn(properties, "id");
}

function parentOf(path: string, found: readonly Collection[]): Collection | undefined {
  const segments = segmentsOf(path);
  const owner = `/${segments.slice(0, -1).join("/")}`;
  return found.find(
    (candidate) =>
      candidate.itemParam !== undefined &&
      normalizedPath(`${candidate.path}/{${candidate.itemParam}}`) === normalizedPath(owner),
  );
}

function isListPath(path: string): boolean {
  const segments = segmentsOf(path);
  return segments.length > 0 && paramOf(segments.at(-1)) === undefined;
}

const BASE_SEGMENT = /^(?:api|v\d+(?:\.\d+)?)$/i;

function commonBase(paths: readonly string[]): number {
  const lists = paths.map(segmentsOf);
  const [first] = lists;
  if (first === undefined || lists.length < 2) return 0;
  let depth = 0;
  while (
    depth < first.length - 1 &&
    lists.every((segments) => segments.length > depth + 1 && segments[depth] === first[depth])
  )
    depth += 1;
  return depth;
}

function nameFor(path: string, parent: Collection | undefined, base = 0): string {
  const segments = segmentsOf(path);
  const segment = segments.at(-1) ?? "";
  if (parent !== undefined) return `${parent.name}-${segment}`;
  const namespace = segments
    .slice(base, -1)
    .filter((part) => paramOf(part) === undefined && !BASE_SEGMENT.test(part));
  const words = new Set(segment.split("-"));
  const kept = namespace.filter((part) => !part.split("-").every((word) => words.has(word)));
  return [...kept, segment].join("-");
}

function preferred(a: Collection, b: Collection): Collection {
  if (a.path.length !== b.path.length) return a.path.length < b.path.length ? a : b;
  return a.path < b.path ? a : b;
}

function isDocument(
  pathItem: Schema,
  shape: ListShape,
  route: { readonly path?: string },
  envelopeKey: string,
): boolean {
  const writable = isRecord(pathItem["put"]) || isRecord(pathItem["patch"]);
  const items = shape.items ?? "";
  return writable && route.path === undefined && items !== "" && items !== envelopeKey;
}

export interface Discovery {
  readonly collections: readonly Collection[];
  readonly skipped: readonly string[];
}

export function discoverCollections(
  spec: unknown,
  paths: Schema,
  envelopeKey: string,
  paged: (pathItem: Schema) => boolean,
): Discovery {
  const skipped: string[] = [];
  const candidates = Object.entries(paths)
    .filter(([path, item]) => isListPath(path) && isRecord(item) && isRecord(item["get"]))
    .sort(([a], [b]) => pathParams(a).length - pathParams(b).length || a.localeCompare(b));
  const found: Collection[] = [];
  const base = commonBase(candidates.map(([path]) => path));
  for (const [path, item] of candidates) {
    const pathItem = item as Schema;
    const params = pathParams(path);
    const route = itemRoute(paths, path);
    const response = responseSchema(spec, pathItem["get"]);
    const shape =
      listShape(spec, response, envelopeKey) ??
      (paged(pathItem) ? untypedPage(spec, response, envelopeKey) : undefined) ??
      (route.path === undefined ? undefined : { rowSchema: undefined, siblings: [] });
    if (shape === undefined || isDocument(pathItem, shape, route, envelopeKey)) continue;
    if (params.length > 0) {
      const parent = parentOf(path, found);
      const lastParam = params.at(-1);
      const segments = segmentsOf(path);
      if (parent === undefined || paramOf(segments.at(-2)) !== lastParam) {
        skipped.push(`GET ${path}: no parent collection owns {${lastParam ?? ""}}; not imported`);
        continue;
      }
      found.push({
        name: nameFor(path, parent),
        segment: segments.at(-1) ?? "",
        path,
        pathItem,
        shape,
        ...(route.param !== undefined && { itemParam: route.param }),
        ...(route.path !== undefined && { itemPath: route.path }),
        parent,
      });
      continue;
    }
    if (found.some((other) => path.startsWith(`${other.path}/`))) continue;
    const name = nameFor(path, undefined, base);
    found.push({
      name,
      segment: segmentsOf(path).at(-1) ?? "",
      path,
      pathItem,
      shape,
      ...(route.param !== undefined && { itemParam: route.param }),
      ...(route.path !== undefined && { itemPath: route.path }),
    });
    for (const sibling of shape.siblings) {
      if (!hasIdentity(spec, sibling.rowSchema)) continue;
      const own = itemRoute(paths, `${path}/${sibling.key}`);
      found.push({
        name: `${singularName(name)}-${sibling.key}`,
        segment: sibling.key,
        path,
        pathItem: { get: pathItem["get"] },
        shape: { items: sibling.key, rowSchema: sibling.rowSchema, siblings: [] },
        ...(own.param !== undefined && { itemParam: own.param }),
        ...(own.path !== undefined && { itemPath: own.path }),
      });
    }
  }
  const byName = new Map<string, Collection>();
  for (const collection of found) {
    const current = byName.get(collection.name);
    byName.set(collection.name, current ? preferred(current, collection) : collection);
  }
  return { collections: [...byName.values()], skipped };
}

export function singularSegment(collection: Collection): string {
  return singularName(collection.segment.replaceAll("-", "_"));
}
