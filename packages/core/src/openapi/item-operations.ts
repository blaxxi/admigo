import type { FieldDef, OperationDef, ResourceDef } from "../model/index.js";

type Kind = "update" | "delete";

interface ItemList {
  readonly resource: string;
  readonly field: string;
  readonly key: string;
}

const ITEM_PATH = /^(.*)\/\{[^/{}]+\}\/([^/{}]+)\/\{([^/{}]+)\}$/;
const SEPARATORS = /[-_]/g;

function spelled(name: string): string {
  return name.replaceAll(SEPARATORS, "").toLowerCase();
}

function keyField(field: FieldDef, key: string): FieldDef | undefined {
  if (field.type !== "list" || field.items?.type !== "object") return undefined;
  return field.items.fields?.find((item) => item.name === key);
}

export function itemListOf(resources: readonly ResourceDef[], path: string): ItemList | undefined {
  const match = ITEM_PATH.exec(path);
  if (match === null) return undefined;
  const [, base, segment = "", key = ""] = match;
  for (const resource of resources) {
    if (resource.path !== base) continue;
    const field = resource.fields.find(
      (candidate) =>
        spelled(candidate.name) === spelled(segment) && keyField(candidate, key) !== undefined,
    );
    if (field !== undefined) return { resource: resource.name, field: field.name, key };
  }
  return undefined;
}

const PREFERENCE: readonly OperationDef["method"][] = ["put", "patch", "post", "delete"];

function kindOf(operation: OperationDef): Kind | undefined {
  if (operation.method === "delete") return "delete";
  return operation.method === "get" ? undefined : "update";
}

function rank(operation: OperationDef): number {
  return PREFERENCE.indexOf(operation.method);
}

function attached(field: FieldDef, key: string, operations: readonly OperationDef[]): FieldDef {
  const own: Partial<Record<Kind, string>> = {};
  for (const operation of [...operations].sort((a, b) => rank(a) - rank(b))) {
    const kind = kindOf(operation);
    if (kind !== undefined && own[kind] === undefined) own[kind] = operation.id;
  }
  const values = keyField(field, key)?.enumValues;
  return {
    ...field,
    itemOperations: { ...own, key },
    ...(values !== undefined && values.length > 0 && { catalog: { key } }),
  };
}

export function withItemOperations(
  resources: readonly ResourceDef[],
  operations: readonly OperationDef[],
): ResourceDef[] {
  const found = operations.flatMap((operation) => {
    const list = itemListOf(resources, operation.path);
    return list === undefined ? [] : [{ list, operation }];
  });
  return resources.map((resource) => {
    const own = found.filter(({ list }) => list.resource === resource.name);
    if (own.length === 0) return resource;
    return {
      ...resource,
      fields: resource.fields.map((field) => {
        const mine = own.filter(({ list }) => list.field === field.name);
        const first = mine[0];
        if (first === undefined || field.itemOperations !== undefined) return field;
        return attached(
          field,
          first.list.key,
          mine.map(({ operation }) => operation),
        );
      }),
    };
  });
}
