import type { InvokeInput } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import type { OperationDef, OperationParam } from "../model/index.js";
import { isAbsentQueryValue } from "./query-string.js";

function hasQueryValue(query: Record<string, unknown>, name: string): boolean {
  return Object.hasOwn(query, name) && !isAbsentQueryValue(query[name]);
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  const wanted = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === wanted);
}

function isMissing(param: OperationParam, input: InvokeInput): boolean {
  switch (param.in) {
    case "path":
      return false;
    case "query":
      return !hasQueryValue(input.query ?? {}, param.name);
    case "header":
      return !hasHeader(input.headers ?? {}, param.name);
  }
}

export function assertRequiredParams(op: OperationDef, input: InvokeInput): void {
  const missing = op.params.find((param) => param.required && isMissing(param, input));
  if (missing === undefined) return;
  throw new AdminError("server", `Missing ${missing.in} parameter: ${missing.name}`);
}
