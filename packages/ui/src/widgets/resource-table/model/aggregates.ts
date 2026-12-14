import type { AdminResource, FieldDef, Query, ResourceDef } from "@admigo/core";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  aggregateQuery,
  buildTree,
  isHierarchical,
  isOnePerParent,
  optionsQuery,
  recordRelations,
  subtreeCounts,
  useRelationNames,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { Labels } from "@/shared/i18n";
import type { ColumnSpec, Row } from "./columns";

const NATIVE = "native";

interface Planned {
  readonly id: string;
  readonly target: AdminResource;
  readonly field: FieldDef;
  readonly request: Parameters<AdminResource["aggregate"]>[0];
}

export interface AggregateItem {
  readonly id: string;
  readonly target: ResourceDef;
  readonly label: string;
  readonly type: FieldDef["type"];
}

export function aggregateColumn(
  item: AggregateItem,
  values: ReadonlyMap<string, number>,
  idField: string,
): ColumnSpec {
  if (item.type === "integer" && isOnePerParent(item.target)) {
    return {
      id: item.id,
      field: {
        ...synthetic(item.id, item.label, "relation"),
        relation: { kind: "belongsTo", resource: item.target.name },
      },
      kind: "relation",
      sortable: false,
      read: (row: Row) => {
        const id = row[idField];
        return (values.get(String(id)) ?? 0) > 0 ? id : undefined;
      },
    };
  }
  const zero = item.type === "integer" ? 0 : undefined;
  return {
    id: item.id,
    field: synthetic(item.id, item.label, item.type),
    kind: item.type === "money" ? "money" : "number",
    sortable: false,
    emptyAtZero: true,
    read: (row: Row) => values.get(String(row[idField])) ?? zero,
  };
}

function synthetic(name: string, label: string, type: FieldDef["type"]): FieldDef {
  return { name, label, type, nullable: true, readOnly: true, required: false, sortable: false };
}

function plan(
  resource: AdminResource,
  admin: readonly AdminResource[],
  label: Labels,
  names: ReadonlyMap<string, string>,
): Planned[] {
  const relations = recordRelations(
    resource.def,
    admin.map(({ def }) => def),
  );
  return relations.flatMap((relation): Planned[] => {
    const target = admin.find(({ def }) => def.name === relation.resource);
    if (target === undefined || target.capabilities().aggregate !== NATIVE) return [];
    const groupBy = { field: relation.foreignKey };
    const name = names.get(relation.name) ?? label.relation(resource.def, relation);
    const money = target.def.fields.find((field) => field.type === "money");
    const count: Planned = {
      id: `${relation.name}:count`,
      target,
      field: synthetic(`${relation.name}:count`, name, "integer"),
      request: { metric: { fn: "count" }, groupBy },
    };
    if (money === undefined) return [count];
    return [
      count,
      {
        id: `${relation.name}:sum`,
        target,
        field: synthetic(
          `${relation.name}:sum`,
          `${name} ${label.field(target.def, money).toLocaleLowerCase()}`,
          "money",
        ),
        request: { metric: { fn: "sum", field: money.name }, groupBy },
      },
    ];
  });
}

export function useRelationColumns(resource: AdminResource, label: Labels): readonly ColumnSpec[] {
  const admin = useAdmin();
  const names = useRelationNames(resource.def);
  const planned = useMemo(
    () => plan(resource, admin.resources, label, names),
    [resource, admin, label, names],
  );
  const results = useQueries({
    queries: planned.map((item) => ({
      ...aggregateQuery(item.target, item.request),
      retry: false,
    })),
  });
  const idField = resource.def.idField;
  const datas = results.map((result) => result.data);
  const hierarchical = isHierarchical(resource.def) && planned.length > 0;
  const all = useQuery({ ...optionsQuery(resource), enabled: hierarchical });
  const tree = useMemo(
    () =>
      hierarchical && all.data !== undefined ? buildTree(resource.def, all.data.items) : undefined,
    [hierarchical, all.data, resource.def],
  );
  return useMemo(
    () =>
      planned.flatMap((item, index): ColumnSpec[] => {
        const buckets = datas[index];
        if (buckets === undefined || (hierarchical && tree === undefined)) return [];
        const direct = new Map(buckets.map((bucket) => [String(bucket.key), bucket.value]));
        const values = tree === undefined ? direct : subtreeCounts(tree, direct);
        return [
          aggregateColumn(
            {
              id: item.id,
              target: item.target.def,
              label: item.field.label,
              type: item.field.type,
            },
            values,
            idField,
          ),
        ];
      }),
    [planned, datas, idField, hierarchical, tree],
  );
}

export function useColumnSum(
  resource: AdminResource,
  column: ColumnSpec | undefined,
  query: Query,
): number | undefined {
  const native = resource.capabilities().aggregate === NATIVE;
  const field = column?.field.name ?? "";
  const sum = useQuery({
    ...aggregateQuery(resource, { metric: { fn: "sum", field }, filters: query.filters }),
    enabled: native && column !== undefined,
    retry: false,
  });
  return column === undefined ? undefined : sum.data?.[0]?.value;
}

export function sumUnderColumn(columns: readonly string[], id: string): boolean {
  return columns.includes(id) && columns.at(-1) !== id;
}
