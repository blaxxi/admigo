import type { Filter } from "../model/index.js";

function choices(filter: Filter): readonly unknown[] | undefined {
  if (filter.op === "eq") return [filter.value];
  if (filter.op === "in" && Array.isArray(filter.value)) return filter.value;
  return undefined;
}

function narrowed(filters: readonly Filter[]): readonly unknown[] {
  const [first, ...rest] = filters.map((filter) => choices(filter) ?? []);
  return rest.reduce<readonly unknown[]>((kept, values) => {
    const allowed = new Set(values.map(String));
    return kept.filter((value) => allowed.has(String(value)));
  }, first ?? []);
}

export function conjoin(filters: readonly Filter[]): readonly Filter[] | undefined {
  const pinned = new Map<string, Filter[]>();
  for (const filter of filters)
    if (choices(filter) !== undefined)
      pinned.set(filter.field, [...(pinned.get(filter.field) ?? []), filter]);
  if ([...pinned.values()].every((group) => group.length === 1)) return filters;
  const merged: Filter[] = [];
  for (const filter of filters) {
    const group = pinned.get(filter.field);
    if (group === undefined || group.length === 1) {
      merged.push(filter);
      continue;
    }
    if (group[0] !== filter) continue;
    const values = narrowed(group);
    if (values.length === 0) return undefined;
    merged.push(
      values.length === 1
        ? { field: filter.field, op: "eq", value: values[0] }
        : { field: filter.field, op: "in", value: values },
    );
  }
  return merged;
}
