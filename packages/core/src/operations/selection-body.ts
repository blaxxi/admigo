import type { FieldDef, OperationDef } from "../model/index.js";

const SELECTION_FIELD = "selection";
const IDS_FIELD = "ids";

function isSelectionObject(field: FieldDef): boolean {
  return field.name === SELECTION_FIELD && (field.type === "json" || field.type === "object");
}

function isIdList(field: FieldDef): boolean {
  return (
    field.name === IDS_FIELD &&
    field.type === "list" &&
    (field.items?.type === "integer" || field.items?.type === "string")
  );
}

function bodyFields(operation: OperationDef): readonly FieldDef[] {
  return operation.body?.fields ?? [];
}

export function hasSelectionObject(operation: OperationDef): boolean {
  return bodyFields(operation).some(isSelectionObject);
}

export function isSelectionBody(operation: OperationDef): boolean {
  return bodyFields(operation).some((field) => isSelectionObject(field) || isIdList(field));
}
