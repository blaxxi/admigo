import type { FieldDef } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { isMoneyAmount } from "../internal/exact-number.js";
import { requireContract } from "./assertions.js";

function relationId(value: unknown, path: string): void {
  requireContract(
    (typeof value === "string" && value.length > 0) ||
      (typeof value === "number" && Number.isFinite(value)),
    `Record shape ${path} must be a relation id`,
  );
}

function assertRelation(value: unknown, field: FieldDef, path: string, parent: unknown): void {
  const relation = field.relation;
  if (relation !== undefined && "polymorphic" in relation) {
    const { polymorphic } = relation;
    const source = polymorphic.location === "siblings" ? parent : value;
    requireContract(isRecord(source), `Record shape ${path} must be a polymorphic relation`);
    const type = source[polymorphic.typeField];
    requireContract(
      typeof type === "string" && Object.hasOwn(polymorphic.resources, type),
      `Record shape ${path} must identify a declared relation resource`,
    );
    relationId(source[polymorphic.idField], path);
    return;
  }
  if (relation?.embedding === "object") {
    assertShape(value, field.fields ?? [], path);
  } else if (relation?.embedding === "link") {
    requireContract(
      typeof value === "string" && URL.canParse(value),
      `Record shape ${path} must be a link`,
    );
  } else {
    relationId(value, path);
  }
}

function assertValue(value: unknown, field: FieldDef, path: string, parent?: unknown): void {
  const valid = (condition: boolean) =>
    requireContract(condition, `Record shape ${path} must match ${field.type}`);
  if (value === null) {
    valid(field.nullable);
    return;
  }
  switch (field.type) {
    case "json":
      return;
    case "number":
      valid(typeof value === "number" && Number.isFinite(value));
      return;
    case "money":
      valid(isMoneyAmount(value, field.money?.scale === "minor"));
      return;
    case "integer":
      valid(typeof value === "number" && Number.isSafeInteger(value));
      return;
    case "boolean":
      valid(typeof value === "boolean");
      return;
    case "enum":
      valid(field.enumValues?.some((option) => option === value) === true);
      return;
    case "object":
      assertShape(value, field.fields ?? [], path);
      return;
    case "list": {
      requireContract(Array.isArray(value), `Record shape ${path} must match list`);
      const items = field.items;
      requireContract(items !== undefined, `Record shape ${path} needs list items`);
      value.forEach((item, index) => assertValue(item, items, `${path}[${index}]`));
      return;
    }
    case "translatable":
      requireContract(isRecord(value), `Record shape ${path} must match translatable`);
      requireContract(field.items !== undefined, `Record shape ${path} needs translation items`);
      for (const [locale, item] of Object.entries(value)) {
        assertValue(item, field.items, `${path}.${locale}`);
      }
      return;
    case "relation":
      assertRelation(value, field, path, parent);
      return;
    case "file":
    case "image":
      valid(typeof value === "string" || value instanceof Blob);
      return;
    default:
      valid(typeof value === "string");
  }
}

export function assertShape(record: unknown, fields: readonly FieldDef[], path = "record"): void {
  requireContract(isRecord(record), `Record shape ${path} must match object`);
  for (const field of fields) {
    if (field.writeOnly) continue;
    const value = record[field.name];
    if (value === undefined) {
      requireContract(!field.required, `Record shape ${path}.${field.name} is required`);
      continue;
    }
    assertValue(value, field, `${path}.${field.name}`, record);
  }
}
