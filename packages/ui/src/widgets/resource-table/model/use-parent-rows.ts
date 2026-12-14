import { deriveValue } from "@admigo/core";
import type { AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { recordQuery } from "@/entities/resource";

type Row = Readonly<Record<string, unknown>>;

const PARENT = "$parent";

function reads(value: unknown): boolean {
  return value !== undefined && JSON.stringify(value).includes(PARENT);
}

export function useParentRows(
  def: ResourceDef,
  parent: AdminResource,
  parentId: string,
  rows: readonly Row[],
): readonly Row[] {
  const fields = useMemo(
    () => def.fields.filter((field: FieldDef) => reads(field.derive)),
    [def.fields],
  );
  const linked = useMemo(
    () =>
      def.fields.some(
        (field) => reads(field.link) || reads(field.disabledWhen) || reads(field.disabledReason),
      ),
    [def.fields],
  );
  const wanted = (fields.length > 0 || linked) && parent.def.operations.get;
  const record = useQuery({ ...recordQuery(parent, parentId), enabled: wanted });
  const source = record.data;
  return useMemo(() => {
    if (!wanted || source === undefined) return rows;
    return rows.map((row) => {
      const scoped: Record<string, unknown> = { ...row, [PARENT]: source };
      for (const field of fields)
        scoped[field.name] = deriveValue(field, scoped, { fields: def.fields });
      return scoped;
    });
  }, [wanted, source, rows, fields, def.fields]);
}
