import { escapeRegExp } from "es-toolkit";
import { FILTER_OPS, isMembershipOp } from "../model/index.js";
import type { FieldDef, FilterOp } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { filterParamName } from "./mapping.js";
import type { RestQueryMapping } from "./mapping-types.js";
import { mergedParams } from "./operations.js";
import type { RawParam } from "./operations.js";
import { flattenSchema, unwrapNullable } from "./refs.js";
import { pluralName } from "../internal/words.js";
import { buildField } from "./fields.js";
import { foreignKeyPrefix } from "./foreign-key.js";

const SORTABLE_EXTENSION = "x-admigo-sortable";
const ALTERNATION = /\(\?:([A-Za-z_][\w.]*(?:\|[A-Za-z_][\w.]*)*)\)/;

interface ListCapabilities {
  readonly search?: boolean;
  readonly fields: readonly FieldDef[];
  readonly ignored: readonly string[];
}

export const SEARCH_NAMES = ["q", "search", "query", "keyword", "filter[search]", "filter[q]"];
const SORT_NAME = /^(?:sort|order)(?:_?by|_?dir(?:ection)?)?$|^dir(?:ection)?$/i;
const SORT_FIELD_NAMES = ["sort_by", "order_by", "sortBy", "orderBy"];
const SORT_DIRECTION_NAMES = [
  "sort_direction",
  "sort_dir",
  "sort_order",
  "sortDirection",
  "sortDir",
  "order_direction",
  "orderDirection",
  "direction",
  "dir",
];

export function sortPairOf(
  declared: ReadonlySet<string>,
  mapping: RestQueryMapping,
): { readonly param: string; readonly directionParam?: string } | undefined {
  if (declared.has(mapping.sort.param) && mapping.sort.directionParam === undefined)
    return undefined;
  const param = SORT_FIELD_NAMES.find((name) => declared.has(name));
  const directionParam = SORT_DIRECTION_NAMES.find((name) => declared.has(name));
  if (param === undefined) return undefined;
  return directionParam === undefined ? { param } : { param, directionParam };
}
const PLAIN_NAME = /^[A-Za-z_]\w*(?:\[\])?$/;
const LIST_SUFFIX = "[]";
const RANGE_SUFFIXES: readonly (readonly [FilterOp, readonly string[]])[] = [
  ["gte", ["_from", "_min", "_after", "_gte", "_start", "_since"]],
  ["lte", ["_to", "_max", "_before", "_lte", "_end", "_until"]],
  ["gt", ["_gt"]],
  ["lt", ["_lt"]],
];
const RANGE_PREFIXES: readonly (readonly [FilterOp, string])[] = [
  ["gte", "min_"],
  ["lte", "max_"],
];
const BARE_RANGES: readonly (readonly [FilterOp, readonly string[]])[] = [
  ["gte", ["from", "after", "since", "start"]],
  ["lte", ["to", "before", "until", "end"]],
];
const BARE_RANGE_FIELD = "date";
const DATE_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);
const SURFACES = ["list", "record", "create", "update"] as const;
const CHOICE_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["enum", "boolean"]);
const SCALAR_TYPES: ReadonlySet<FieldDef["type"]> = new Set([
  "string",
  "integer",
  "number",
  "enum",
]);
const FILTER_ONLY_TYPES: ReadonlySet<FieldDef["type"]> = new Set([
  "integer",
  "number",
  ...CHOICE_TYPES,
  ...DATE_TYPES,
]);

function strings(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const texts = value.filter((v): v is string => typeof v === "string");
  return texts.length === value.length ? texts : undefined;
}

function withoutPrefix(name: string, prefix: string): string {
  return prefix !== "" && name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

function patternNames(pattern: string, sort: RestQueryMapping["sort"]): string[] | undefined {
  const names = ALTERNATION.exec(pattern)?.[1];
  if (names === undefined) return undefined;
  const group = `(?:${names})`;
  const prefixes =
    sort.descPrefix === "" ? [""] : [`${sort.descPrefix}?`, `${escapeRegExp(sort.descPrefix)}?`];
  const separators = [sort.separator, escapeRegExp(sort.separator)];
  const shapes = prefixes.flatMap((prefix) => [
    `^${prefix}${group}$`,
    ...separators.map((separator) => `^${prefix}${group}(?:${separator}${prefix}${group})*$`),
  ]);
  return shapes.includes(pattern) ? names.split("|") : undefined;
}

function sortableNames(
  spec: unknown,
  param: RawParam,
  sort: RestQueryMapping["sort"],
): ReadonlySet<string> | undefined {
  const declared = strings(param.source[SORTABLE_EXTENSION]);
  if (declared !== undefined) return new Set(declared);
  const schema = flattenSchema(spec, param.schema) ?? {};
  const items = flattenSchema(spec, schema["items"]) ?? {};
  const values = strings(schema["enum"]) ?? strings(items["enum"]);
  if (values !== undefined) return new Set(values.map((v) => withoutPrefix(v, sort.descPrefix)));
  const pattern = schema["pattern"] ?? items["pattern"];
  const names = typeof pattern === "string" ? patternNames(pattern, sort) : undefined;
  return names === undefined ? undefined : new Set(names);
}

export function paramSchema(spec: unknown, param: RawParam | undefined): Record<string, unknown> {
  return unwrapNullable(flattenSchema(spec, param?.schema) ?? {}).schema;
}

function admitsList(spec: unknown, param: RawParam | undefined): boolean {
  if (param === undefined) return true;
  const schema = paramSchema(spec, param);
  if (schema["type"] === "array") return true;
  const type = schema["type"];
  return (
    (type === undefined || type === "string") &&
    schema["enum"] === undefined &&
    schema["format"] === undefined
  );
}

function filterOpsOf(
  spec: unknown,
  field: FieldDef,
  params: ReadonlyMap<string, RawParam>,
  filter: RestQueryMapping["filter"],
): FilterOp[] {
  const ops = FILTER_OPS.filter((op) => isMembershipOp(op) === (field.type === "list"));
  const nameOf = (op: FilterOp): string | undefined => {
    const token = filter.ops[op];
    return token === undefined ? undefined : filterParamName(field.name, token, filter);
  };
  return ops.filter((op) => {
    const name = nameOf(op);
    if (name === undefined || !params.has(name)) return false;
    if (op !== "in") return true;
    const shared = ops.some((other) => other !== "in" && nameOf(other) === name);
    return !shared || admitsList(spec, params.get(name));
  });
}

function isArrayParam(spec: unknown, param: RawParam | undefined): boolean {
  return paramSchema(spec, param)["type"] === "array";
}

const ANY_OF_SUFFIX = "[in]";
const BRACKET_RANGES: readonly FilterOp[] = ["gt", "gte", "lt", "lte"];

function explicitParams(
  spec: unknown,
  field: FieldDef,
  params: ReadonlyMap<string, RawParam>,
  filter: RestQueryMapping["filter"],
): Partial<Record<FilterOp, string>> {
  const found: Partial<Record<FilterOp, string>> = {};
  const name = field.name;
  const anyOf =
    filter.opStyle === "suffix" ? filterParamName(name, ANY_OF_SUFFIX, filter) : undefined;
  if (field.type === "list" && anyOf !== undefined && params.has(anyOf)) found.hasAny = anyOf;
  if (filter.opStyle === "suffix")
    for (const op of BRACKET_RANGES) {
      const bracket = filterParamName(name, `[${op}]`, filter);
      if (params.has(bracket)) found[op] = bracket;
    }
  if (params.has(name)) found[isArrayParam(spec, params.get(name)) ? "in" : "eq"] = name;
  if (params.has(`${name}${LIST_SUFFIX}`)) found.in = `${name}${LIST_SUFFIX}`;
  const plural = pluralName(name);
  if (found.in === undefined && isArrayParam(spec, params.get(plural))) found.in = plural;
  const prefix = foreignKeyPrefix(name);
  if (found.eq === undefined && prefix !== undefined && params.has(prefix)) found.eq = prefix;
  for (const [op, suffixes] of RANGE_SUFFIXES) {
    const match = suffixes.map((suffix) => `${name}${suffix}`).find((n) => params.has(n));
    if (match !== undefined) found[op] = match;
  }
  for (const [op, start] of RANGE_PREFIXES)
    if (params.has(`${start}${name}`)) found[op] = `${start}${name}`;
  return found;
}

function paramEnum(spec: unknown, param: RawParam | undefined): FieldDef["enumValues"] {
  if (param === undefined) return undefined;
  const field = buildField(spec, param.name, param.schema, [], [], new Map());
  return field.enumValues ?? field.items?.enumValues;
}

function mappedChoices(
  spec: unknown,
  field: FieldDef,
  ops: readonly FilterOp[],
  byName: ReadonlyMap<string, RawParam>,
  filter: RestQueryMapping["filter"],
): FieldDef["enumValues"] {
  for (const op of ops.filter((candidate) => candidate === "eq" || candidate === "in")) {
    const name = filterParamName(field.name, filter.ops[op] ?? "", filter);
    const choices = paramEnum(spec, byName.get(name));
    if (choices !== undefined) return choices;
  }
  return undefined;
}

function filterOnlyField(spec: unknown, param: RawParam): FieldDef {
  const array = isArrayParam(spec, param);
  const name = param.name.endsWith(LIST_SUFFIX)
    ? param.name.slice(0, -LIST_SUFFIX.length)
    : param.name;
  const schema = array ? paramSchema(spec, param)["items"] : param.schema;
  const op: FilterOp = array ? "in" : "eq";
  return {
    ...buildField(spec, name, schema, [], [], new Map()),
    readOnly: true,
    absentFrom: [...SURFACES],
    filterOps: [op],
    filterParams: { [op]: param.name },
  };
}

const RANGE_TYPES: ReadonlySet<FieldDef["type"]> = new Set([
  ...DATE_TYPES,
  "integer",
  "number",
  "money",
]);

function rangeOf(name: string): { stem: string; op: FilterOp } | undefined {
  for (const [op, suffixes] of RANGE_SUFFIXES) {
    const suffix = suffixes.find((s) => name.endsWith(s) && name.length > s.length);
    if (suffix !== undefined) return { stem: name.slice(0, -suffix.length), op };
  }
  for (const [op, start] of RANGE_PREFIXES)
    if (name.startsWith(start) && name.length > start.length)
      return { stem: name.slice(start.length), op };
  for (const [op, names] of BARE_RANGES) if (names.includes(name)) return { stem: "", op };
  return undefined;
}

function rangeFields(
  spec: unknown,
  params: readonly RawParam[],
  known: ReadonlySet<string>,
): FieldDef[] {
  const groups = new Map<string, { param: RawParam; op: FilterOp }[]>();
  for (const param of params) {
    const range = rangeOf(param.name);
    if (range === undefined || known.has(range.stem)) continue;
    groups.set(range.stem, [...(groups.get(range.stem) ?? []), { param, op: range.op }]);
  }
  return [...groups].flatMap(([stem, members]) => {
    const [first] = members;
    if (first === undefined || new Set(members.map((m) => m.op)).size !== members.length) return [];
    const name = stem === "" ? BARE_RANGE_FIELD : stem;
    if (known.has(name)) return [];
    const field = buildField(spec, name, first.param.schema, [], [], new Map());
    if (!RANGE_TYPES.has(field.type) || (stem === "" && !DATE_TYPES.has(field.type))) return [];
    const bound = Object.fromEntries(members.map((m) => [m.op, m.param.name]));
    return [
      {
        ...field,
        readOnly: true,
        absentFrom: [...SURFACES],
        filterOps: FILTER_OPS.filter((op) => bound[op] !== undefined),
        filterParams: bound,
      },
    ];
  });
}

function unsortable(params: readonly { readonly name: string }[]): Set<string> | undefined {
  return params.length > 0 && !params.some((p) => SORT_NAME.test(p.name)) ? new Set() : undefined;
}

export function readListCapabilities(
  spec: unknown,
  pathItem: unknown,
  fields: readonly FieldDef[],
  mapping: RestQueryMapping,
): ListCapabilities {
  const operation = isRecord(pathItem) ? pathItem["get"] : undefined;
  const params = mergedParams(
    spec,
    isRecord(pathItem) ? pathItem : {},
    isRecord(operation) ? operation : {},
  ).filter((p) => p.location === "query");
  const declared = new Set(params.map((p) => p.name));
  const byName = new Map(params.map((p) => [p.name, p]));
  const pair = sortPairOf(declared, mapping);
  const sortName = pair?.param ?? mapping.sort.param;
  const sortParam = params.find((p) => p.name === sortName);
  const sortable =
    sortParam === undefined ? unsortable(params) : sortableNames(spec, sortParam, mapping.sort);
  const filterOps = new Map(
    fields.map((f) => [f.name, filterOpsOf(spec, f, byName, mapping.filter)]),
  );
  const consumed = new Set<string>([
    mapping.sort.param,
    ...(pair === undefined
      ? []
      : [pair.param, ...(pair.directionParam === undefined ? [] : [pair.directionParam])]),
    ...(mapping.page.kind === "offset"
      ? [mapping.page.pageParam, mapping.page.perPageParam]
      : [mapping.page.afterParam, mapping.page.firstParam]),
    ...(mapping.search === undefined ? [] : [mapping.search.param]),
    ...SEARCH_NAMES,
    ...fields.flatMap((field) =>
      (filterOps.get(field.name) ?? []).map((op) => {
        const token = mapping.filter.ops[op] ?? "";
        return filterParamName(field.name, token, mapping.filter);
      }),
    ),
  ]);
  const explicit = new Map(
    fields.flatMap((field) => {
      if ((filterOps.get(field.name) ?? []).length > 0) return [];
      const found = explicitParams(spec, field, byName, mapping.filter);
      return Object.keys(found).length === 0 ? [] : [[field.name, found] as const];
    }),
  );
  for (const found of explicit.values())
    for (const name of Object.values(found)) consumed.add(name);
  const rest = params.filter((p) => !consumed.has(p.name) && !SORT_NAME.test(p.name));
  const known = new Set(fields.map((field) => field.name));
  const plain = rest.filter((p) => PLAIN_NAME.test(p.name));
  const ranges = rangeFields(spec, plain, known);
  const ranged = new Set(ranges.flatMap((field) => Object.values(field.filterParams ?? {})));
  const only = [
    ...ranges,
    ...plain
      .filter((p) => !ranged.has(p.name))
      .map((p) => filterOnlyField(spec, p))
      .filter(
        (field) =>
          !known.has(field.name) &&
          (field.filterOps?.includes("in") === true
            ? SCALAR_TYPES.has(field.type)
            : FILTER_ONLY_TYPES.has(field.type)),
      ),
  ];
  const taken = new Set([
    ...consumed,
    ...only.flatMap((field) => Object.values(field.filterParams ?? {})),
  ]);
  const ignored = params
    .filter((p) => !taken.has(p.name) && PLAIN_NAME.test(p.name) && !p.required)
    .filter((p) => p.style !== "deepObject" && paramSchema(spec, p)["type"] !== "object")
    .map((p) => p.name);
  const filtersKnown =
    [...filterOps.values()].some((ops) => ops.length > 0) ||
    explicit.size > 0 ||
    only.length > 0 ||
    (params.length > 0 && rest.length === 0);
  return {
    ...(params.length > 0 && {
      search: mapping.search !== undefined && declared.has(mapping.search.param),
    }),
    fields: [
      ...fields.map((field) => {
        const bound = explicit.get(field.name);
        const choices =
          bound?.eq === undefined
            ? mappedChoices(spec, field, filterOps.get(field.name) ?? [], byName, mapping.filter)
            : paramEnum(spec, byName.get(bound.eq));
        return {
          ...field,
          ...(choices !== undefined &&
            field.type === "string" &&
            field.enumValues === undefined && { type: "enum" as const, enumValues: choices }),
          ...(sortable !== undefined && { sortable: sortable.has(field.name) }),
          ...(sortable?.has(field.name) === true &&
            pair !== undefined &&
            pair.directionParam === undefined && { sortDirection: "desc" as const }),
          ...(filtersKnown && {
            filterOps:
              bound === undefined
                ? (filterOps.get(field.name) ?? [])
                : FILTER_OPS.filter((op) => bound[op] !== undefined),
          }),
          ...(bound !== undefined && { filterParams: bound }),
        };
      }),
      ...only,
    ],
    ignored,
  };
}
