import type { OperationDef } from "../model/index.js";

const PATH_PARAMETER = /^\{.*\}$/;

function isSynthesizedId(operation: OperationDef): boolean {
  return operation.id === `${operation.method} ${operation.path}`;
}

function lastStaticPathSegment(path: string): string {
  return (
    path
      .split("/")
      .filter((s) => s !== "" && !PATH_PARAMETER.test(s))
      .at(-1) ?? ""
  );
}

export function intentSegment(operation: OperationDef): string {
  if (isSynthesizedId(operation)) return lastStaticPathSegment(operation.path);
  return operation.id.split(".").at(-1) ?? operation.id;
}
