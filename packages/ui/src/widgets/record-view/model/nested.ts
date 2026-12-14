import type { FieldDef, ResourceDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { schemaLabel } from "@/shared/i18n";

type Row = Readonly<Record<string, unknown>>;
type Find = (name: string) => ResourceDef | undefined;

const SEPARATOR = ".";

function childOf(field: FieldDef, name: string, find: Find): FieldDef | undefined {
  const own = field.fields?.find((candidate) => candidate.name === name);
  if (own !== undefined) return own;
  const variant = field.union?.variants
    .flatMap((candidate) => candidate.fields ?? [])
    .find((candidate) => candidate.name === name);
  if (variant !== undefined) return variant;
  const target =
    field.relation !== undefined && "resource" in field.relation
      ? find(field.relation.resource)
      : undefined;
  return target?.fields.find((candidate) => candidate.name === name);
}

export function nestedField(def: ResourceDef, path: string, find: Find): FieldDef | undefined {
  const [head = "", ...rest] = path.split(SEPARATOR);
  let field = def.fields.find((candidate) => candidate.name === head);
  if (rest.length === 0 || field === undefined) return field;
  for (const name of rest) {
    const next: FieldDef | undefined = childOf(field, name, find);
    field = next ?? {
      name,
      type: "string",
      label: schemaLabel(name),
      nullable: true,
      readOnly: true,
      required: false,
    };
  }
  return { ...field, name: path, readOnly: true };
}

export function withPaths(record: Row, fields: readonly FieldDef[]): Row {
  const paths = fields.filter((field) => field.name.includes(SEPARATOR));
  if (paths.length === 0) return record;
  return {
    ...record,
    ...Object.fromEntries(paths.map((field) => [field.name, get(record, field.name)])),
  };
}
