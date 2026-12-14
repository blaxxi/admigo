import type { DataSource } from "./types.js";

export function dataSourceProblem(source: DataSource): string | undefined {
  if (source.kind === "openapi" && source.specUrl === undefined) {
    return 'dataSource kind "openapi" requires a specUrl';
  }
  if (source.kind === "rest" && source.specUrl !== undefined) {
    return 'dataSource kind "rest" cannot have a specUrl';
  }
  return undefined;
}
