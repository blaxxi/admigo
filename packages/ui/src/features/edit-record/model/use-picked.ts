import { isId } from "@admigo/core/primitives";
import type { Admin, AdminResource, FieldDef, Id } from "@admigo/core";
import { useQueries } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import {
  relationKey,
  relationResource,
  PICKED,
  lookupQuery,
  recordOptions,
  sourceOptionsQuery,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { SourceOption } from "@/entities/resource";

type Row = Readonly<Record<string, unknown>>;
type Values = Readonly<Record<string, unknown>>;
type Picked = Readonly<Record<string, Row>>;

interface Wanted {
  readonly name: string;
  readonly target: AdminResource;
  readonly id: Id;
  readonly key: string | undefined;
}

function named(fields: readonly FieldDef[], names: readonly string[]): readonly FieldDef[] {
  return fields.filter((field) => names.includes(field.name));
}

function wanted(
  admin: Admin,
  fields: readonly FieldDef[],
  names: readonly string[],
  values: Values,
): Wanted[] {
  return named(fields, names).flatMap((field) => {
    if (field.options !== undefined) return [];
    const resource = relationResource(field);
    const target = admin.findResource(resource);
    const id = values[field.name];
    if (target === undefined || !isId(id)) return [];
    return [{ name: field.name, target, id, key: relationKey(field, target.def) }];
  });
}

function remoteFields(fields: readonly FieldDef[], names: readonly string[]): readonly FieldDef[] {
  return named(fields, names).filter(
    (field) => field.options?.kind === "resource" || field.options?.kind === "operation",
  );
}

function rows(entries: readonly Wanted[], data: readonly unknown[]): Picked {
  return Object.fromEntries(
    entries.flatMap(({ name }, index) => {
      const found = data[index];
      return typeof found === "object" && found !== null ? [[name, { ...found }]] : [];
    }),
  );
}

function chosen(
  field: FieldDef,
  options: readonly SourceOption[] | undefined,
  values: Values,
): Row | undefined {
  const value = values[field.name];
  if (!isId(value)) return undefined;
  return options?.find((option) => String(option.value) === String(value))?.row;
}

function withOptionRows(
  fields: readonly FieldDef[],
  names: readonly string[],
  values: Values,
  relations: Picked,
  remote: readonly (readonly SourceOption[] | undefined)[],
): Picked {
  const picked: Record<string, Row> = { ...relations };
  remoteFields(fields, names).forEach((field, index) => {
    const row = chosen(field, remote[index], values);
    if (row !== undefined) picked[field.name] = row;
  });
  for (const field of named(fields, names)) {
    if (field.options?.kind !== "record") continue;
    const row = chosen(field, recordOptions(field, { ...values, [PICKED]: picked }), values);
    if (row !== undefined) picked[field.name] = row;
  }
  return picked;
}

export function usePicked(
  fields: readonly FieldDef[],
  names: readonly string[],
  values: Values,
): Picked {
  const admin = useAdmin();
  const entries = wanted(admin, fields, names, values);
  const found = useQueries({
    queries: entries.map(({ target, id, key }) => lookupQuery(target, id, key)),
  });
  const relations = rows(
    entries,
    found.map((result) => result.data),
  );
  const context = { ...values, [PICKED]: relations };
  const loaded = useQueries({
    queries: remoteFields(fields, names).map((field) => sourceOptionsQuery(admin, field, context)),
  });
  return withOptionRows(
    fields,
    names,
    values,
    relations,
    loaded.map((result) => result.data),
  );
}

export function cachedPicked(
  client: QueryClient,
  admin: Admin,
  fields: readonly FieldDef[],
  names: readonly string[],
  values: Values,
): Picked {
  const entries = wanted(admin, fields, names, values);
  const relations = rows(
    entries,
    entries.map(({ target, id, key }) =>
      client.getQueryData(lookupQuery(target, id, key).queryKey),
    ),
  );
  const context = { ...values, [PICKED]: relations };
  return withOptionRows(
    fields,
    names,
    values,
    relations,
    remoteFields(fields, names).map((field) =>
      client.getQueryData(sourceOptionsQuery(admin, field, context).queryKey),
    ),
  );
}
