import { isPlainObject } from "es-toolkit/predicate";
import { z } from "zod";
import type { Writable } from "type-fest";
import { AdminError } from "../errors.js";
import type { AdminErrorKind } from "../errors.js";
import { toIsoString } from "../internal/iso-date.js";
import { propertyPathSchema, readProperty } from "../internal/property-path.js";
import type { FieldDef, Filter, FilterOp, ListResult, Query } from "../model/index.js";
import { arrayParamPairs } from "./array-params.js";
import type { FilterListMapping, RestQueryMapping } from "./mapping-types.js";
import { presets } from "./presets.js";

const OP_PLACEHOLDER = "{op}";
const FIELD_PLACEHOLDER = "{field}";
const OMITTED_OP_SEGMENT = "[{op}]";

const filterOps = [
  "eq",
  "neq",
  "lt",
  "lte",
  "gt",
  "gte",
  "in",
  "notIn",
  "contains",
  "startsWith",
  "isNull",
  "hasAny",
  "hasAll",
  "hasNone",
] as const satisfies readonly FilterOp[];

const filterSchema = z
  .strictObject({
    param: z.string().min(1),
    ops: z.partialRecord(z.enum(filterOps), z.string()),
    opStyle: z.enum(["suffix", "value-prefix", "param-template"]),
    arraySeparator: z.string(),
    booleans: z.strictObject({ true: z.string(), false: z.string() }).optional(),
    arrayParams: z.enum(["join", "repeat", "brackets"]).optional(),
  })
  .refine((f) => f.opStyle !== "param-template" || f.param.includes(OP_PLACEHOLDER), {
    message: "param-template filters need an {op} placeholder in filter.param",
    path: ["param"],
  })
  .refine(
    (f) =>
      f.opStyle !== "param-template" ||
      !Object.values(f.ops).includes("") ||
      !f.param.replaceAll(OMITTED_OP_SEGMENT, "").includes(OP_PLACEHOLDER),
    {
      message: `param-template filters with an empty op token must wrap the placeholder as ${OMITTED_OP_SEGMENT}`,
      path: ["param"],
    },
  );

const ADMIN_ERROR_KINDS = [
  "validation",
  "unauthorized",
  "forbidden",
  "notFound",
  "conflict",
  "unsupported",
  "server",
  "network",
] as const satisfies readonly AdminErrorKind[];
const PARENT_PLACEHOLDER = "{parent}";
const KEY_PLACEHOLDER = "{key}";

const keyPathSchema = z.array(z.string().min(1)).min(1);

const errorFormatSchema = z.strictObject({
  errorsKey: z.string().min(1),
  messageKeys: z.array(z.string().min(1)),
  codePaths: z.array(keyPathSchema),
  validationMessageKeys: z.array(z.string().min(1)),
  formMessageKeys: z.array(z.string().min(1)),
  formErrorKeys: z.array(z.string().min(1)),
  entryFieldKeys: z.array(z.string().min(1)),
  entryPointerPaths: z.array(keyPathSchema),
  entryMessageKeys: z.array(z.string().min(1)),
  entryFormMessageKeys: z.array(z.string().min(1)),
  pointerPrefixes: z.array(keyPathSchema),
  statusKinds: z.record(z.string().regex(/^\d{3}$/), z.enum(ADMIN_ERROR_KINDS)),
});

const formEncodingSchema = z.strictObject({
  trueValue: z.string(),
  falseValue: z.string(),
  nullValue: z.string(),
  nestedKey: z
    .string()
    .refine((key) => key.includes(PARENT_PLACEHOLDER) && key.includes(KEY_PLACEHOLDER), {
      message: `nestedKey needs ${PARENT_PLACEHOLDER} and ${KEY_PLACEHOLDER} placeholders`,
    }),
});

const methodOverrideSchema = z
  .strictObject({
    field: z.string().min(1).optional(),
    header: z.string().min(1).optional(),
  })
  .refine((o) => o.field !== undefined || o.header !== undefined, {
    message: "methodOverride needs a field or a header",
  });

const filterListSchema = z.strictObject({
  param: z.string().min(1),
  field: z.string().min(1),
  values: z.string().min(1),
  exclude: z.string().min(1).optional(),
  fields: z.array(z.string().min(1)).optional(),
});

export const mappingSchema = z.strictObject({
  filter: filterSchema,
  filterList: filterListSchema.optional(),
  search: z.strictObject({ param: z.string().min(1) }).optional(),
  sort: z.strictObject({
    param: z.string().min(1),
    descPrefix: z.string(),
    separator: z.string(),
    directionParam: z.string().min(1).optional(),
  }),
  page: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("offset"),
      pageParam: z.string().min(1),
      perPageParam: z.string().min(1),
    }),
    z.strictObject({
      kind: z.literal("cursor"),
      afterParam: z.string().min(1),
      firstParam: z.string().min(1),
    }),
  ]),
  response: z.strictObject({
    itemsPath: propertyPathSchema,
    totalPath: propertyPathSchema.optional(),
    totalHeader: z.literal("X-Total-Count").optional(),
    linksHeader: z.literal("Link").optional(),
    nextCursorPath: propertyPathSchema.optional(),
    itemEnvelope: z
      .strictObject({ key: z.string().min(1), siblings: z.array(z.string().min(1)) })
      .optional(),
  }),
  writes: z
    .union([
      z.strictObject({
        multipartUpdate: z.literal("put").optional(),
        form: formEncodingSchema.optional(),
      }),
      z.strictObject({
        multipartUpdate: z.literal("methodOverride"),
        methodOverride: methodOverrideSchema,
        form: formEncodingSchema.optional(),
      }),
    ])
    .optional(),
  errors: errorFormatSchema.partial().optional(),
});

export function resolveMapping(m: string | Record<string, unknown>): RestQueryMapping {
  if (typeof m === "string") {
    if (!Object.hasOwn(presets, m)) {
      throw new AdminError("server", `Unknown REST mapping preset "${m}"`);
    }
    return presets[m as keyof typeof presets];
  }
  const parsed = mappingSchema.safeParse(m);
  if (!parsed.success) {
    throw new AdminError("server", `Invalid REST mapping: ${z.prettifyError(parsed.error)}`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

function stringify(value: unknown, separator: string): string {
  if (Array.isArray(value)) return value.map((v) => stringify(v, separator)).join(separator);
  if (value instanceof Date) return toIsoString(value, "Filter value");
  if (isPlainObject(value)) {
    throw new AdminError("server", "Filter value must not be a plain object");
  }
  return String(value);
}

export function filterText(op: FilterOp, value: unknown, separator: string): string {
  if (op === "isNull") {
    if (typeof value !== "boolean") {
      throw new AdminError("server", "Filter operator isNull requires a boolean value");
    }
    return String(value);
  }
  if (value === null || (Array.isArray(value) && value.includes(null))) {
    throw new AdminError("server", `Filter operator ${op} cannot compare with null; use isNull`);
  }
  return stringify(value, separator);
}

function mappedText(op: FilterOp, value: unknown, filter: RestQueryMapping["filter"]): string {
  if (typeof value === "boolean" && filter.booleans !== undefined)
    return value ? filter.booleans.true : filter.booleans.false;
  return filterText(op, value, filter.arraySeparator);
}

function fillTemplate(template: string, field: string): string {
  return template.replaceAll(FIELD_PLACEHOLDER, () => field);
}

export function filterParamName(
  field: string,
  token: string,
  filter: RestQueryMapping["filter"],
): string {
  const name = fillTemplate(filter.param, field);
  switch (filter.opStyle) {
    case "suffix":
      return name + token;
    case "value-prefix":
      return name;
    case "param-template":
      return token === ""
        ? name.replaceAll(OMITTED_OP_SEGMENT, "").replaceAll(OP_PLACEHOLDER, "")
        : name.replaceAll(OP_PLACEHOLDER, () => token);
  }
}

function encodeFilter(
  field: string,
  op: FilterOp,
  value: unknown,
  filter: RestQueryMapping["filter"],
): [string, string] {
  const token = filter.ops[op];
  if (token === undefined) {
    throw new AdminError("server", `Filter operator ${op} is not supported by this API`);
  }
  const raw = mappedText(op, value, filter);
  const name = filterParamName(field, token, filter);
  return [name, filter.opStyle === "value-prefix" ? token + raw : raw];
}

const OPERATOR_KEYED = /\]\[[^\]]+\]$/;

function declaredValues(
  value: unknown,
  op: FilterOp,
  name: string,
  filter: RestQueryMapping["filter"],
): readonly (readonly [string, string])[] {
  if (typeof value === "boolean") return [[name, mappedText(op, value, filter)]];
  if (!Array.isArray(value) || op === "isNull")
    return [[name, filterText(op, value, filter.arraySeparator)]];
  const texts = value.map((item: unknown) => filterText(op, item, filter.arraySeparator));
  return OPERATOR_KEYED.test(name)
    ? [[name, texts.join(filter.arraySeparator)]]
    : arrayParamPairs(name, texts, filter);
}

const LISTED_OPS: ReadonlySet<FilterOp> = new Set(["eq", "in", "neq", "notIn"]);

function listed(filter: Filter, list: FilterListMapping | undefined): boolean {
  return (
    list !== undefined &&
    LISTED_OPS.has(filter.op) &&
    (list.fields === undefined || list.fields.includes(filter.field))
  );
}

function appendFilterList(
  params: URLSearchParams,
  filters: readonly Filter[],
  list: FilterListMapping,
  m: RestQueryMapping,
): void {
  filters.forEach((filter, index) => {
    const entry = `${list.param}[${String(index)}]`;
    const values = Array.isArray(filter.value) ? filter.value : [filter.value];
    params.append(`${entry}[${list.field}]`, filter.field);
    values.forEach((value: unknown, at) => {
      params.append(
        `${entry}[${list.values}][${String(at)}]`,
        filterText(filter.op, value, m.filter.arraySeparator),
      );
    });
    if (list.exclude === undefined) return;
    const exclude = filter.op === "neq" || filter.op === "notIn";
    const booleans = m.filter.booleans ?? { true: "true", false: "false" };
    params.append(`${entry}[${list.exclude}]`, exclude ? booleans.true : booleans.false);
  });
}

export function appendFilters(
  params: URLSearchParams,
  filters: readonly Filter[],
  m: RestQueryMapping,
  fields: readonly FieldDef[] = [],
): void {
  const list = m.filterList;
  if (list !== undefined) {
    appendFilterList(
      params,
      filters.filter((filter) => listed(filter, list)),
      list,
      m,
    );
  }
  for (const f of filters) {
    if (listed(f, list)) continue;
    const declared = fields.find((field) => field.name === f.field)?.filterParams?.[f.op];
    if (declared !== undefined) {
      for (const [name, value] of declaredValues(f.value, f.op, declared, m.filter))
        params.append(name, value);
      continue;
    }
    const [name, value] = encodeFilter(f.field, f.op, f.value, m.filter);
    params.append(name, value);
  }
}

function sortKey(field: string, fields: readonly FieldDef[]): string {
  return fields.find((candidate) => candidate.name === field)?.sortKey ?? field;
}

function appendSort(
  params: URLSearchParams,
  sort: Query["sort"],
  m: RestQueryMapping["sort"],
  fields: readonly FieldDef[],
): void {
  const [first] = sort;
  if (first === undefined) return;
  if (m.directionParam !== undefined) {
    params.append(m.param, sortKey(first.field, fields));
    params.append(m.directionParam, first.dir);
    return;
  }
  const value = sort
    .map((s) => (s.dir === "desc" ? m.descPrefix : "") + sortKey(s.field, fields))
    .join(m.separator);
  params.append(m.param, value);
}

export function buildSearchParams(
  q: Query,
  m: RestQueryMapping,
  fields: readonly FieldDef[] = [],
): URLSearchParams {
  const params = new URLSearchParams();
  appendFilters(params, q.filters, m, fields);
  if (q.search !== undefined && q.search !== "") {
    if (!m.search) throw new AdminError("server", "Search is not supported by this API");
    params.append(m.search.param, q.search);
  }
  appendSort(params, q.sort, m.sort, fields);
  if (m.page.kind === "offset" && q.page.kind === "offset") {
    params.append(m.page.pageParam, String(q.page.page));
    params.append(m.page.perPageParam, String(q.page.perPage));
  } else if (m.page.kind === "cursor" && q.page.kind === "cursor") {
    if (q.page.after !== undefined) params.append(m.page.afterParam, q.page.after);
    params.append(m.page.firstParam, String(q.page.first));
  } else if (m.page.kind === "cursor" && q.page.kind === "offset" && q.page.page === 1) {
    params.append(m.page.firstParam, String(q.page.perPage));
  } else {
    throw new AdminError("server", `Page kind ${q.page.kind} does not match the API mapping`);
  }
  return params;
}

export function parseListResponse(body: unknown, m: RestQueryMapping): ListResult {
  const items = readProperty(body, m.response.itemsPath);
  if (!Array.isArray(items)) {
    throw new AdminError("server", `List response has no array at "${m.response.itemsPath}"`);
  }
  const result: Writable<ListResult> = { items: items as Record<string, unknown>[] };
  if (m.response.totalPath !== undefined) {
    const total = readProperty(body, m.response.totalPath);
    if (typeof total === "number" && Number.isFinite(total)) result.total = total;
  }
  if (m.response.nextCursorPath !== undefined) {
    const next = readProperty(body, m.response.nextCursorPath);
    if (typeof next === "string" && next !== "") result.nextCursor = next;
  }
  return result;
}
