import { AdminError } from "../errors.js";
import { isEnumValue } from "../model/index.js";
import type { Filter, Query } from "../model/index.js";
import { filterParamName, filterText } from "./mapping.js";
import type { RestQueryMapping } from "./mapping-types.js";

type FilterMapping = RestQueryMapping["filter"];

const FIELD_PLACEHOLDER = "{field}";
const EQUALITY_TOKEN = "";

function unsupported(reason: string): AdminError {
  return new AdminError("server", `${reason} cannot be part of a bulk selection for this API`);
}

function filterToken(filter: Filter, mapping: FilterMapping): string {
  const token = mapping.ops[filter.op];
  if (token === undefined) {
    throw new AdminError("server", `Filter operator ${filter.op} is not supported by this API`);
  }
  return token;
}

function filterKey(filter: Filter, mapping: FilterMapping): string {
  const token = filterToken(filter, mapping);
  switch (mapping.opStyle) {
    case "suffix":
      return filter.field + token;
    case "value-prefix":
      return filter.field;
    case "param-template":
      if (token !== "") throw unsupported(`Filter operator ${filter.op}`);
      return filter.field;
  }
}

function filterValue(filter: Filter, mapping: FilterMapping): unknown {
  const text = filterText(filter.op, filter.value, mapping.arraySeparator);
  const token = filterToken(filter, mapping);
  if (mapping.opStyle === "value-prefix" && token !== "") return token + text;
  return isEnumValue(filter.value) ? filter.value : text;
}

function searchKey(mapping: RestQueryMapping): string {
  if (mapping.search === undefined) {
    throw new AdminError("server", "Search is not supported by this API");
  }
  const param = mapping.search.param;
  const template = filterParamName(FIELD_PLACEHOLDER, EQUALITY_TOKEN, mapping.filter);
  const [before, after, ...rest] = template.split(FIELD_PLACEHOLDER);
  const wrapsField =
    before !== undefined &&
    after !== undefined &&
    rest.length === 0 &&
    param.length > before.length + after.length &&
    param.startsWith(before) &&
    param.endsWith(after);
  if (!wrapsField) throw unsupported("Search");
  return param.slice(before.length, param.length - after.length);
}

function entries(query: Query, mapping: RestQueryMapping): [string, unknown][] {
  const filters = query.filters.map((filter): [string, unknown] => [
    filterKey(filter, mapping.filter),
    filterValue(filter, mapping.filter),
  ]);
  const search = query.search ?? "";
  return search === "" ? filters : [...filters, [searchKey(mapping), search]];
}

export function selectionFilter(query: Query, mapping: RestQueryMapping): Record<string, unknown> {
  const list = entries(query, mapping);
  const keys = new Set<string>();
  for (const [key] of list) {
    if (keys.has(key)) {
      throw new AdminError("server", `Bulk selection cannot filter on ${key} twice`);
    }
    keys.add(key);
  }
  return Object.fromEntries(list);
}
