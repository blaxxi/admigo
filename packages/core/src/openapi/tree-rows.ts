import type { FieldDef, ResourceDef } from "../model/index.js";
import { isRecord } from "../primitives/value.js";

const CHILDREN_NAMES = ["children", "subcategories", "descendants"];
const PARENT_NAME = "parent_id";

export function flattenTree(
  items: readonly unknown[],
  tree: NonNullable<NonNullable<ResourceDef["listing"]>["tree"]>,
  idField: string,
): unknown[] {
  const rows: unknown[] = [];
  const walk = (nodes: readonly unknown[], parent: unknown) => {
    for (const node of nodes) {
      if (!isRecord(node)) continue;
      const { [tree.children]: children, ...own } = node;
      rows.push(
        parent === undefined || own[tree.parent] !== undefined
          ? own
          : { ...own, [tree.parent]: parent },
      );
      if (Array.isArray(children)) walk(children, own[idField]);
    }
  };
  walk(items, undefined);
  return rows;
}

function sameShape(
  name: string,
  field: FieldDef,
  fields: readonly FieldDef[],
  idField: string,
): boolean {
  const item = field.items;
  if (field.type !== "list" || item === undefined) return false;
  const relation = item.relation;
  if (relation !== undefined && "resource" in relation) return relation.resource === name;
  if (item.type !== "object" || !CHILDREN_NAMES.includes(field.name)) return false;
  const inner = new Set((item.fields ?? []).map((own) => own.name));
  const shared = fields.filter((own) => own.name !== field.name && inner.has(own.name));
  return inner.size === 0 || (inner.has(idField) && shared.length >= 2);
}

export function treeShape(
  name: string,
  fields: readonly FieldDef[],
  idField: string,
):
  | {
      readonly tree: { readonly children: string; readonly parent: string };
      readonly fields: readonly FieldDef[];
    }
  | undefined {
  const children = fields.find((field) => sameShape(name, field, fields, idField));
  if (children === undefined) return undefined;
  const linked = fields.find(
    (field) =>
      field.relation !== undefined &&
      "resource" in field.relation &&
      field.relation.resource === name,
  );
  const parent = linked?.name ?? PARENT_NAME;
  const kept = fields.filter((field) => field.name !== children.name);
  const withParent =
    linked !== undefined || kept.some((field) => field.name === parent)
      ? kept
      : [
          ...kept,
          {
            name: parent,
            type: "relation" as const,
            label: "Parent",
            nullable: true,
            readOnly: false,
            required: false,
            relation: { resource: name, kind: "belongsTo" as const },
          },
        ];
  return { tree: { children: children.name, parent }, fields: withParent };
}
