import type { FieldDef, OperationDef, ResourceDef } from "../model/index.js";
import { pickIdField } from "./route-keys.js";

type Kind = "create" | "update" | "delete";

interface ItemList {
  readonly resource: string;
  readonly field: string;
  readonly key: string;
}

interface Wired {
  readonly list: ItemList;
  readonly kind: Kind;
  readonly operation: OperationDef;
}

const ITEM_PATH = /^(.*)\/\{[^/{}]+\}\/([^/{}]+)\/\{([^/{}]+)\}$/;
const LIST_PATH = /^(.*)\/\{[^/{}]+\}\/([^/{}]+)$/;
const SEPARATORS = /[-_]/g;
const PREFERENCE: readonly OperationDef["method"][] = ["put", "patch", "post", "delete"];

function spelled(name: string): string {
  return name.replaceAll(SEPARATORS, "").toLowerCase();
}

function itemFields(field: FieldDef): readonly FieldDef[] | undefined {
  if (field.type !== "list" || field.items?.type !== "object") return undefined;
  return field.items.fields;
}

function itemKey(field: FieldDef, param: string | undefined): string | undefined {
  const items = itemFields(field);
  if (items === undefined || items.length === 0) return undefined;
  return pickIdField(items, items, param);
}

function listOf(
  resources: readonly ResourceDef[],
  base: string,
  segment: string,
  param?: string,
): ItemList | undefined {
  for (const resource of resources) {
    if (resource.path !== base) continue;
    for (const field of resource.fields) {
      if (spelled(field.name) !== spelled(segment)) continue;
      const key = itemKey(field, param);
      if (key !== undefined) return { resource: resource.name, field: field.name, key };
    }
  }
  return undefined;
}

export function itemListOf(resources: readonly ResourceDef[], path: string): ItemList | undefined {
  const match = ITEM_PATH.exec(path);
  if (match === null) return undefined;
  const [, base = "", segment = "", param = ""] = match;
  return listOf(resources, base, segment, param);
}

function itemCreateOf(
  resources: readonly ResourceDef[],
  operation: OperationDef,
): ItemList | undefined {
  if (operation.method !== "post") return undefined;
  const match = LIST_PATH.exec(operation.path);
  if (match === null) return undefined;
  const [, base = "", segment = ""] = match;
  return listOf(resources, base, segment);
}

function itemKind(operation: OperationDef): Kind | undefined {
  if (operation.method === "delete") return "delete";
  return operation.method === "get" ? undefined : "update";
}

function wiring(resources: readonly ResourceDef[], operation: OperationDef): Wired | undefined {
  const item = itemListOf(resources, operation.path);
  const kind = item === undefined ? undefined : itemKind(operation);
  if (item !== undefined && kind !== undefined) return { list: item, kind, operation };
  const created = itemCreateOf(resources, operation);
  return created === undefined ? undefined : { list: created, kind: "create", operation };
}

function rank(wired: Wired): number {
  return PREFERENCE.indexOf(wired.operation.method);
}

function attached(field: FieldDef, wired: readonly Wired[]): FieldDef {
  const own: Partial<Record<Kind, string>> = {};
  for (const { kind, operation } of [...wired].sort((a, b) => rank(a) - rank(b))) {
    own[kind] ??= operation.id;
  }
  const key = wired.find(({ kind }) => kind !== "create")?.list.key ?? wired[0]?.list.key;
  const values = itemFields(field)?.find((item) => item.name === key)?.enumValues;
  return {
    ...field,
    itemOperations: { ...own, ...(key !== undefined && { key }) },
    ...(key !== undefined && values !== undefined && values.length > 0 && { catalog: { key } }),
  };
}

export function withItemOperations(
  resources: readonly ResourceDef[],
  operations: readonly OperationDef[],
): ResourceDef[] {
  const found = operations.flatMap((operation) => wiring(resources, operation) ?? []);
  return resources.map((resource) => {
    const own = found.filter(({ list }) => list.resource === resource.name);
    if (own.length === 0) return resource;
    return {
      ...resource,
      fields: resource.fields.map((field) => {
        const mine = own.filter(({ list }) => list.field === field.name);
        if (mine.length === 0 || field.itemOperations !== undefined) return field;
        return attached(field, mine);
      }),
    };
  });
}
