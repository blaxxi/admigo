import type { ReadonlyDeep } from "type-fest";
import type { RestQueryMapping } from "./mapping-types.js";

function deepFreeze<T extends object>(value: T): ReadonlyDeep<T> {
  for (const child of Object.values(value)) {
    if (typeof child === "object" && child !== null) deepFreeze(child);
  }
  return Object.freeze(value) as ReadonlyDeep<T>;
}

const generic: RestQueryMapping = {
  filter: {
    param: "{field}",
    ops: {
      eq: "",
      neq: "_ne",
      lt: "_lt",
      lte: "_lte",
      gt: "_gt",
      gte: "_gte",
      in: "_in",
      contains: "_like",
    },
    opStyle: "suffix",
    arraySeparator: ",",
  },
  search: { param: "q" },
  sort: { param: "sort", descPrefix: "-", separator: "," },
  page: { kind: "offset", pageParam: "page", perPageParam: "per_page" },
  response: { itemsPath: "data", totalPath: "total" },
};

const laravel: RestQueryMapping = {
  filter: {
    param: "filter[{field}]",
    ops: { eq: "", in: "", hasAny: "" },
    opStyle: "suffix",
    arraySeparator: ",",
    booleans: { true: "1", false: "0" },
    arrayParams: "brackets",
  },
  search: { param: "filter[search]" },
  sort: { param: "sort", descPrefix: "-", separator: "," },
  page: { kind: "offset", pageParam: "page", perPageParam: "per_page" },
  response: {
    itemsPath: "data",
    totalPath: "meta.total",
    itemEnvelope: { key: "data", siblings: ["meta", "links"] },
  },
  writes: {
    multipartUpdate: "methodOverride",
    methodOverride: { field: "_method" },
    form: { trueValue: "1", falseValue: "0", nullValue: "", nestedKey: "{parent}[{key}]" },
  },
  errors: { formErrorKeys: ["_global"], statusKinds: { "419": "unauthorized" } },
};

export const presets: Readonly<Record<"generic" | "laravel", RestQueryMapping>> = Object.freeze({
  generic: deepFreeze(generic),
  laravel: deepFreeze(laravel),
});
