import type { Filter, Query, ResourceDef, FieldDef } from "../model/index.js";
import { identifier, keyFilter, quoted, idValue, primaryKey } from "./keys.js";
import { appendMemberships, isMembership } from "./membership.js";
import type { Joins } from "./membership.js";
import type { ResourceOptions } from "./types.js";
import { unsupported } from "../internal/unsupported.js";

function scalar(value: unknown): string {
  if (typeof value === "string") return value;
  return quoted(value);
}

function pattern(value: unknown): string {
  if (typeof value !== "string") unsupported("Pattern filters need a string");
  if (value === "") unsupported("Pattern filters need a nonempty value");
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function filterValue(filter: Filter, field: FieldDef, settings: ResourceOptions): string {
  const { op, value } = filter;
  const type = field.type;
  const json =
    type === "json" ||
    ["json", "jsonb"].includes(field.format ?? "") ||
    settings.jsonFields?.includes(filter.field) === true;
  switch (op) {
    case "eq":
    case "neq":
      if (value === null) return op === "eq" ? "is.null" : "not.is.null";
      if (typeof value === "boolean") return `${op === "neq" ? "not." : ""}is.${value}`;
      if (json || type === "object") return `${op}.${JSON.stringify(value)}`;
      if (type === "list" && Array.isArray(value)) return `${op}.{${value.map(quoted).join(",")}}`;
      return `${op}.${scalar(value)}`;
    case "lt":
    case "lte":
    case "gt":
    case "gte":
      return `${op}.${scalar(value)}`;
    case "in":
    case "notIn":
      if (!Array.isArray(value)) unsupported(`The ${op} operator needs an array`);
      return `${op === "notIn" ? "not." : ""}in.(${value.map(quoted).join(",")})`;
    case "isNull":
      if (typeof value !== "boolean" && value !== null)
        unsupported("isNull needs a boolean or null");
      return value === false ? "not.is.null" : "is.null";
    case "contains":
      if (json || type === "object")
        return `${settings.arrayOperator ?? "cs"}.${JSON.stringify(value)}`;
      if (type === "list") {
        if (!Array.isArray(value)) unsupported("Array containment needs an array");
        return `${settings.arrayOperator ?? "cs"}.{${value.map(quoted).join(",")}}`;
      }
      return `${settings.patternOperator === "like" ? "match" : "imatch"}.${pattern(value)}`;
    case "startsWith":
      return `${settings.patternOperator === "like" ? "match" : "imatch"}.^${pattern(value)}`;
    default:
      return unsupported("Unsupported filter operator");
  }
}

export function queryParams(
  r: ResourceDef,
  query: Pick<Query, "filters" | "search"> & Partial<Query>,
  settings: ResourceOptions,
  { paginate = true, joins }: { readonly paginate?: boolean; readonly joins?: Joins } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  for (const filter of query.filters) {
    const field = r.fields.find((f) => f.name === filter.field);
    if (
      !field ||
      field.filterOps?.includes(filter.op) === false ||
      (isMembership(filter) && field.type !== "list")
    )
      unsupported(`Unsupported filter ${filter.field}.${filter.op}`);
    if (isMembership(filter)) continue;
    if (filter.field === r.idField && primaryKey(r, settings).length > 1) {
      if (filter.op !== "eq" && filter.op !== "in") unsupported("Composite keys support eq and in");
      const values = filter.op === "eq" ? [filter.value] : filter.value;
      if (!Array.isArray(values)) unsupported("The in operator needs an array");
      for (const [name, value] of keyFilter(r, settings, values.map(idValue)))
        params.append(name, value);
    } else params.append(identifier(filter.field), filterValue(filter, field, settings));
  }
  appendMemberships(r, query.filters, params, joins);
  if (query.search !== undefined && query.search !== "") {
    if (!settings.search) unsupported(`No full-text search field configured for ${r.name}`);
    const { field, language, mode = "wfts" } = settings.search;
    params.append(
      identifier(field),
      `${mode}${language ? `(${identifier(language)})` : ""}.${query.search}`,
    );
  }
  if (paginate) {
    if (query.page?.kind !== "offset") unsupported("PostgREST supports offset pagination");
    const { page, perPage } = query.page;
    if (
      ![page, perPage].every((n) => Number.isSafeInteger(n) && n > 0) ||
      !Number.isSafeInteger(page * perPage)
    )
      unsupported("Invalid pagination range");
    params.set("limit", String(perPage));
    params.set("offset", String((page - 1) * perPage));
    if (query.sort?.length)
      params.set(
        "order",
        query.sort
          .map((sort) => {
            if (
              !r.fields.some((f) => f.name === sort.field && f.sortable !== false) ||
              !["asc", "desc"].includes(sort.dir)
            )
              unsupported(`Unsupported sort ${sort.field}`);
            return `${identifier(sort.field)}.${sort.dir}`;
          })
          .join(","),
      );
  }
  return params;
}
