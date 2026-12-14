import type { ConfigIssue } from "../config/types.js";
import type { FieldDef, FilterOp } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import { labelFromName } from "../primitives/name.js";

export const object = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

export function issue(resource: string, field: string, message: string): ConfigIssue {
  return {
    code: "adapter.configuration",
    resource,
    field,
    path: `resources.${resource}${field ? `.fields.${field}` : ""}`,
    message,
  };
}

const BASIC: readonly FilterOp[] = ["eq", "neq", "in", "isNull"];
const ORDERED: readonly FilterOp[] = ["eq", "neq", "lt", "lte", "gt", "gte", "in", "isNull"];

export function fields(
  schema: Record<string, unknown>,
  resource: string,
  issues: ConfigIssue[],
  depth = 0,
  reportLifecycle = true,
): FieldDef[] {
  const required = Array.isArray(schema["required"]) ? schema["required"] : [];
  return Object.entries(object(schema["properties"])).map(([name, raw]) =>
    field(name, object(raw), required.includes(name), resource, issues, depth, reportLifecycle),
  );
}

function field(
  name: string,
  s: Record<string, unknown>,
  required: boolean,
  resource: string,
  issues: ConfigIssue[],
  depth: number,
  reportLifecycle: boolean,
): FieldDef {
  const format = typeof s["format"] === "string" ? s["format"] : "";
  const enums = Array.isArray(s["enum"])
    ? s["enum"].filter((v): v is string | number | boolean =>
        ["string", "number", "boolean"].includes(typeof v),
      )
    : undefined;
  let type: FieldDef["type"] = "json";
  if (enums?.length) type = "enum";
  else if (s["type"] === "array" || format.endsWith("[]")) type = "list";
  else if (s["type"] === "object") type = "object";
  else if (s["type"] === "boolean" || format === "bool") type = "boolean";
  else if (
    s["type"] === "integer" ||
    /^(int[248]|int32|int64|smallint|bigint|integer)$/.test(format)
  )
    type = "integer";
  else if (s["type"] === "number" || /^(numeric|decimal|real|double precision)/.test(format))
    type = "number";
  else if (format === "date") type = "date";
  else if (/^(timestamp|timestamptz|date-time)/.test(format)) type = "datetime";
  else if (format === "uuid") type = "string";
  else if (s["type"] === "string") type = format === "text" ? "text" : "string";
  if (depth > 8) type = "json";
  if (type === "json")
    issues.push(
      issue(
        resource,
        name,
        "JSON shape or PostgreSQL type is not described; supply field metadata.",
      ),
    );
  if (
    reportLifecycle &&
    (name === "status" || name.endsWith("_status") || format.endsWith("_status"))
  ) {
    issues.push(
      issue(
        resource,
        name,
        enums?.length
          ? "Lifecycle values are known; allowed transitions cannot be inferred."
          : "Status CHECK values and lifecycle transitions are not exposed by OpenAPI.",
      ),
    );
  }
  const defaultValue = s["default"];
  const expression = typeof defaultValue === "string" && /\w+\s*\(/.test(defaultValue);
  const description = typeof s["description"] === "string" ? s["description"] : undefined;
  const structured = ["json", "object", "list"].includes(type);
  const textual =
    !format || /^(text|varchar|char|character varying|character|citext)(\(\d+\))?$/.test(format);
  const unknownString = (type === "string" || type === "text") && format !== "uuid" && !textual;
  const ops =
    type === "list" || type === "object"
      ? (["eq", "neq", "contains", "isNull"] as const)
      : type === "json"
        ? (["isNull"] as const)
        : type === "boolean" || type === "enum" || format === "uuid" || unknownString
          ? BASIC
          : ORDERED;
  return {
    name,
    label: labelFromName(name),
    type,
    ...(format && { format }),
    nullable: s["nullable"] === true || !required,
    required: required && defaultValue === undefined,
    readOnly:
      s["readOnly"] === true ||
      (expression &&
        (description?.includes("<pk/>") === true ||
          (type === "datetime" && /^(created|updated|inserted|modified)_?(at|on)$/i.test(name)))),
    sortable: !structured && !unknownString,
    filterOps:
      (type === "text" || type === "string") && textual ? [...ops, "contains", "startsWith"] : ops,
    ...(description !== undefined && { description }),
    ...(defaultValue !== undefined && !expression && { default: defaultValue }),
    ...(enums?.length && { enumValues: enums }),
    ...(type === "object" && { fields: fields(s, resource, issues, depth + 1, reportLifecycle) }),
    ...(type === "list" && {
      items: field("item", object(s["items"]), false, resource, issues, depth + 1, reportLifecycle),
    }),
  };
}
