import { isId } from "@admigo/core/primitives";
import type { ActionDef, FieldDef, Id, OperationDef } from "@admigo/core";
import type { ActionTarget } from "./invoke-input";
import { formFields } from "./placement";
import type { PlacedAction } from "./placement";

type Row = Readonly<Record<string, unknown>>;

export type ItemKind = "create" | "update" | "delete";

const PATH_PARAM = /\{([^/{}]+)\}/g;
const KINDS: readonly ItemKind[] = ["update", "create", "delete"];

type Worded = NonNullable<PlacedAction["worded"]>;

export function pathParams(operation: OperationDef): readonly string[] {
  return [...operation.path.matchAll(PATH_PARAM)].map((match) => match[1] ?? "");
}

export function placedFor(
  operation: OperationDef,
  kind: ItemKind,
  label: string,
  confirmed = true,
  worded?: Partial<Worded> & { readonly success: string },
): PlacedAction {
  const asks = kind === "delete" && confirmed;
  const action: ActionDef = {
    operationId: operation.id,
    label,
    placement: [],
    destructive: asks,
    ...(asks && { confirm: operation.confirm ?? { title: label } }),
    ...(worded !== undefined && { successMessage: worded.success }),
  };
  return {
    action,
    operation,
    needsForm: formFields(operation).length > 0,
    disabled: false,
    ...(worded?.title !== undefined &&
      worded.submit !== undefined && {
        worded: {
          title: worded.title,
          submit: worded.submit,
          ...(worded.body === undefined ? {} : { body: worded.body }),
        },
      }),
  };
}

export function itemTarget(
  operation: OperationDef,
  parentId: Id,
  item: Row,
  key: string,
): ActionTarget {
  const params = pathParams(operation);
  const parent = Object.fromEntries(params.slice(0, -1).map((name) => [name, String(parentId)]));
  const own = item[key];
  return isId(own) ? { kind: "record", id: own, record: item, parent } : { kind: "none" };
}

export interface ItemAction {
  readonly field: FieldDef;
  readonly kind: ItemKind;
  readonly item: Row;
  readonly present: boolean;
}

export function itemAction(
  fields: readonly FieldDef[],
  record: Row,
  operationId: string,
  wanted: string,
): ItemAction | undefined {
  for (const field of fields) {
    const operations = field.itemOperations;
    if (operations === undefined) continue;
    const key = operations.key ?? "id";
    const items: unknown = record[field.name];
    const found = (Array.isArray(items) ? items : []).find(
      (item: unknown): item is Row =>
        typeof item === "object" && item !== null && String(Reflect.get(item, key)) === wanted,
    );
    const kind =
      found === undefined
        ? operations.create === operationId
          ? "create"
          : field.catalog !== undefined && operations.update === operationId
            ? "update"
            : undefined
        : KINDS.find((candidate) => operations[candidate] === operationId);
    if (kind !== undefined)
      return { field, kind, item: found ?? { [key]: wanted }, present: found !== undefined };
  }
  return undefined;
}
