import type { FormatIssue } from "../forms/types.js";
import { isJsonMediaType } from "../internal/media-type.js";
import type { ActionDef, FieldDef, OperationDef } from "../model/index.js";
import { createForm } from "./form.js";
import { operationValidation } from "./form-validation.js";
import type { OperationRunner } from "./form-validation.js";
import type { LoadRecord } from "./runtime-rules.js";
import type { AdminForm } from "./types.js";

interface OperationFormContext {
  readonly operations: OperationRunner;
  readonly formatIssue?: FormatIssue;
  readonly loadRecord?: LoadRecord;
}

function bodyFields(operation: OperationDef): readonly FieldDef[] {
  const body = operation.body;
  if (body === undefined) return [];
  const contentType = body.contentTypes.find(isJsonMediaType) ?? body.contentTypes[0];
  return contentType === undefined ? [] : (body.fieldsByContentType[contentType] ?? []);
}

function pickedField(operation: OperationDef, name: string, resource: string): FieldDef {
  const param = operation.params.find((candidate) => candidate.name === name);
  return {
    name,
    type: "relation",
    label: param?.field.label ?? name,
    nullable: false,
    readOnly: false,
    required: true,
    relation: { resource, kind: "belongsTo" },
  };
}

function paramFields(operation: OperationDef, action: ActionDef | undefined): readonly FieldDef[] {
  if (operation.method !== "get") return [];
  const picked = new Set(Object.keys(action?.params ?? {}));
  return operation.params
    .filter((param) => param.in !== "header" && !picked.has(param.name))
    .map((param) => ({ ...param.field, name: param.name, required: param.required }));
}

function patched(field: FieldDef, action: ActionDef | undefined): FieldDef {
  const patch = action?.fields?.[field.name];
  return patch === undefined ? field : { ...field, ...patch, name: field.name };
}

function actionFields(operation: OperationDef, action: ActionDef | undefined): readonly FieldDef[] {
  const mapped = new Set(Object.keys(action?.input ?? {}));
  const key = action?.idempotencyKey?.field;
  if (key !== undefined) mapped.add(key);
  const fixed = operation.crud !== undefined && mapped.size > 0;
  const picked = Object.entries(action?.params ?? {}).map(([name, source]) =>
    pickedField(operation, name, source.resource),
  );
  const asked = bodyFields(operation)
    .filter(
      (field) => !mapped.has(field.name) && field.fixed === undefined && (!fixed || field.required),
    )
    .map((field) => patched(field, action));
  return [...paramFields(operation, action), ...asked, ...picked];
}

export function createOperationForm(
  operation: OperationDef,
  context: OperationFormContext,
  action?: ActionDef,
): AdminForm {
  const { operations, formatIssue, loadRecord } = context;
  return createForm({
    subject: operation.id,
    fields: actionFields(operation, action),
    mode: "create",
    validation: operationValidation(operation, operations),
    operations,
    ...(formatIssue !== undefined && { formatIssue }),
    ...(loadRecord !== undefined && { loadRecord }),
  });
}
