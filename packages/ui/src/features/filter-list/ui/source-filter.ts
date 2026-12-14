import type { Admin, FieldDef, ResourceDef } from "@admigo/core";
import type { QueryClient } from "@tanstack/react-query";
import { omit } from "es-toolkit/object";
import { sourceOptionsQuery } from "@/entities/resource";
import type { FilterField, FilterOption } from "@/shared/ui/reui";
import { filterSource } from "../model/filter-fields";
import type { Filter } from "../model/filter-fields";

type Row = Readonly<Record<string, unknown>>;

function activeValues(filters: readonly Filter[]): Row {
  return Object.fromEntries(
    filters.filter((filter) => filter.op === "eq").map((filter) => [filter.field, filter.value]),
  );
}

function filterPicker(field: FieldDef): FieldDef {
  const own = field.surfaces?.filter?.picker;
  const rest = omit(field, ["picker"]);
  return own === undefined ? rest : { ...rest, picker: own };
}

export function withSourceOptions(
  admin: Admin,
  client: QueryClient,
  def: ResourceDef,
  fields: readonly FilterField[],
  filters: readonly Filter[],
): FilterField[] {
  const values = activeValues(filters);
  return fields.map((filter) => {
    const field = def.fields.find((candidate) => candidate.name === filter.id);
    const source = field === undefined ? undefined : filterSource(field);
    if (
      field === undefined ||
      source === undefined ||
      source.kind === "record" ||
      source.kind === "meta"
    )
      return filter;
    const query = sourceOptionsQuery(admin, { ...filterPicker(field), options: source }, values);
    const waiting = query.enabled === false && source.kind !== "static";
    const load = async (): Promise<FilterOption[]> => {
      if (waiting) return [];
      const options = await client.fetchQuery(query);
      return options.map((option) => ({
        value: String(option.value),
        label: option.label,
        disabled: option.disabled,
      }));
    };
    return {
      ...omit(filter, ["editor", "renderValue", "options"]),
      type: "select",
      disabled: waiting,
      loadOptions: load,
      resolveValues: async (picked: string[]) =>
        (await load()).filter((option) => picked.includes(option.value)),
    };
  });
}
