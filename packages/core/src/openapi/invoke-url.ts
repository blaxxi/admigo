import type { InvokeInput } from "../adapter/types.js";
import { AdminError } from "../errors.js";
import { isDotSegment } from "../internal/record-key.js";
import type { OperationDef } from "../model/index.js";
import type { ArrayParams } from "./array-params.js";
import { serializeQuery } from "./query-string.js";

function fillPath(op: OperationDef, input: InvokeInput): string {
  const values = input.path ?? {};
  return op.path.replace(/\{([^}]+)\}/g, (_match, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    if (value === undefined || value === "") {
      throw new AdminError("server", `Missing path parameter: ${name}`);
    }
    const text = String(value);
    if (isDotSegment(text)) {
      throw new AdminError("server", `Invalid path parameter: ${name}`);
    }
    return encodeURIComponent(text);
  });
}

export function buildInvokeUrl(op: OperationDef, input: InvokeInput, arrays?: ArrayParams): string {
  const path = fillPath(op, input);
  const query = serializeQuery(op, input.query ?? {}, arrays);
  return query === "" ? path : `${path}?${query}`;
}
