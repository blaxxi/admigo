import type { FilterOp, ResourceDef } from "../model/index.js";

const TITLE_FILTER_OPS: readonly FilterOp[] = ["contains", "startsWith", "eq"];

export function titleFilterOp(resource: ResourceDef, title: string): FilterOp | undefined {
  const ops = resource.fields.find((field) => field.name === title)?.filterOps ?? [];
  return TITLE_FILTER_OPS.find((op) => ops.includes(op));
}
