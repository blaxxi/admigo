import type { AdminResource, Query } from "@admigo/core";
import type { QueryClient } from "@tanstack/react-query";
import { aggregateQuery } from "@/entities/resource";
import type { FilterField, FilterOption } from "@/shared/ui/reui";

type Filter = Query["filters"][number];

const COUNTED: ReadonlySet<string> = new Set(["enum", "boolean"]);
const NO_GROUP = "null";

function matching(options: readonly FilterOption[], typed: string): FilterOption[] {
  const needle = typed.trim().toLocaleLowerCase();
  return options.filter(
    (option) => needle === "" || option.label.toLocaleLowerCase().includes(needle),
  );
}

export function withOptionCounts(
  resource: AdminResource,
  client: QueryClient,
  fields: readonly FilterField[],
  filters: readonly Filter[],
): FilterField[] {
  if (resource.capabilities().aggregate === "none") return [...fields];
  return fields.map((filter) => {
    const field = resource.def.fields.find((candidate) => candidate.name === filter.id);
    const options = filter.options;
    if (field === undefined || options === undefined || !COUNTED.has(field.type)) return filter;
    if (filter.loadOptions !== undefined) return filter;
    const others = filters.filter((own) => own.field !== field.name);
    return {
      ...filter,
      loadOptions: async (typed) => {
        const groups = await client
          .fetchQuery(
            aggregateQuery(resource, {
              metric: { fn: "count" },
              groupBy: { field: field.name },
              filters: others,
            }),
          )
          .catch(() => undefined);
        const counts = new Map((groups ?? []).map((group) => [group.key ?? NO_GROUP, group.value]));
        return matching(options, typed).map((option) => {
          const count = counts.get(option.value);
          return count === undefined ? option : { ...option, count };
        });
      },
    };
  });
}
