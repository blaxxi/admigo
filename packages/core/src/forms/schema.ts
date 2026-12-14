import { z } from "zod";
import { isEqual } from "es-toolkit";
import { compilePattern } from "../internal/compile-pattern.js";
import { isEmptyValue, isRecord } from "../primitives/value.js";
import { evaluateRule } from "../rules/evaluate.js";
import type {
  EnumValue,
  FieldConstraints,
  FieldDef,
  FieldType,
  ResourceDef,
} from "../model/index.js";
import { customIssueParams, requiredMessage } from "./issues.js";
import { relativeDate } from "./relative-date.js";
import { moneyTextSchema } from "./money.js";
import { negated } from "../internal/exact-number.js";
import { compareExact, exactOf } from "../primitives/exact.js";
import type { FormatIssue, FormMode } from "./types.js";
import { isId } from "../primitives/id.js";

type FieldSource = Pick<ResourceDef, "fields">;

function stringSchema(
  c: FieldConstraints,
  base: z.ZodString | z.ZodEmail | z.ZodURL = z.string(),
): z.ZodType {
  let schema = base;
  if (c.minLength !== undefined) schema = schema.min(c.minLength);
  if (c.maxLength !== undefined) schema = schema.max(c.maxLength);
  const regex = c.pattern === undefined ? undefined : compilePattern(c.pattern);
  if (regex) schema = schema.regex(regex);
  return schema;
}

function numberSchema(c: FieldConstraints, integer: boolean): z.ZodType {
  let schema = integer ? z.number().int() : z.number();
  if (c.minimum !== undefined) schema = schema.min(c.minimum);
  if (c.maximum !== undefined) schema = schema.max(c.maximum);
  if (c.exclusiveMinimum !== undefined) schema = schema.gt(c.exclusiveMinimum);
  if (c.exclusiveMaximum !== undefined) schema = schema.lt(c.exclusiveMaximum);
  if (c.multipleOf !== undefined) schema = schema.multipleOf(c.multipleOf);
  return schema;
}

function isStringList(values: readonly EnumValue[]): values is readonly string[] {
  return values.every((value) => typeof value === "string");
}

function enumSchema(values: readonly EnumValue[]): z.ZodType {
  if (values.length === 0) return z.string();
  return isStringList(values) ? z.enum(values) : z.literal(values);
}

const TYPE_ISSUE = { params: customIssueParams("type") };
const STRING_INPUT_TYPES: ReadonlySet<FieldType> = new Set([
  "string",
  "text",
  "email",
  "url",
  "date",
  "datetime",
  "enum",
  "relation",
]);

function isFileValue(value: unknown): value is Blob | string {
  return value instanceof Blob || typeof value === "string";
}

function withoutAbsent(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

function nestedSchema(fields: readonly FieldDef[], format?: FormatIssue): z.ZodType {
  const writable = writableFields({ fields });
  const schema = z
    .object(
      Object.fromEntries(
        writable.map((field) => [field.name, shapeSchema(field, "create", format)]),
      ),
    )
    .passthrough()
    .superRefine(ruleChecks(writable, "create", format), { when: () => true });
  return z.unknown().transform((input, ctx) => {
    const result = schema.safeParse(isRecord(input) ? withoutHidden(input, writable) : input, {
      reportInput: true,
    });
    if (!result.success) {
      for (const issue of result.error.issues) ctx.addIssue({ ...issue, message: undefined });
      return z.NEVER;
    }
    return isRecord(input) ? withoutAbsent({ ...input, ...result.data }) : result.data;
  });
}

function accepts(accept: readonly string[], file: Blob): boolean {
  const type = file.type.toLowerCase();
  const name = file instanceof File ? file.name.toLowerCase() : "";
  return accept.some((entry) => {
    const wanted = entry.trim().toLowerCase();
    if (wanted.startsWith(".")) return name.endsWith(wanted);
    if (wanted.endsWith("/*")) return type.startsWith(wanted.slice(0, -1));
    return type === wanted;
  });
}

function fileSchema(field: FieldDef): z.ZodType {
  const limits = field.file;
  const value = z.custom<Blob | string>(isFileValue, TYPE_ISSUE);
  if (limits === undefined) return value;
  return value
    .refine(
      (file) =>
        !(file instanceof Blob) || limits.maxBytes === undefined || file.size <= limits.maxBytes,
      { params: customIssueParams("maxBytes"), abort: true },
    )
    .refine(
      (file) =>
        !(file instanceof Blob) || limits.accept === undefined || accepts(limits.accept, file),
      { params: customIssueParams("fileType") },
    );
}

function relationSchema(field: FieldDef, format?: FormatIssue): z.ZodType {
  const id = z.custom<string | number>(isId, TYPE_ISSUE);
  const relation = field.relation;
  if (relation !== undefined && "polymorphic" in relation) {
    const { polymorphic } = relation;
    if (polymorphic.location === "siblings") return id;
    return z
      .object({
        [polymorphic.typeField]: enumSchema(Object.keys(polymorphic.resources)),
        [polymorphic.idField]: id,
      })
      .passthrough();
  }
  if (relation?.embedding === "link") return z.url();
  if (relation?.embedding === "object") {
    return field.fields === undefined
      ? z.record(z.string(), z.unknown())
      : nestedSchema(field.fields, format);
  }
  return id;
}

function localizedSchema(field: FieldDef, format?: FormatIssue): z.ZodType {
  const translations = z.record(
    z.string(),
    field.items === undefined ? z.string() : presentSchema(field.items, format),
  );
  const required = field.requiredLocales ?? [];
  if (required.length === 0) return translations;
  const filled = z.custom<string>((value) => typeof value === "string" && value.trim() !== "", {
    params: customIssueParams("required"),
    ...(format === undefined && { message: requiredMessage(field.name, format) }),
  });
  return z
    .looseObject(Object.fromEntries(required.map((locale) => [locale, filled])))
    .and(translations);
}

function scalarSchema(
  type: FieldType,
  field: FieldDef,
  c: FieldConstraints,
  format?: FormatIssue,
): z.ZodType {
  switch (type) {
    case "string":
    case "text":
      return stringSchema(c);
    case "email":
      return stringSchema(c, z.email());
    case "url":
      return stringSchema(c, z.url());
    case "integer":
      return numberSchema(c, true);
    case "number":
      return numberSchema(c, false);
    case "money":
      return z.union([numberSchema(c, field.money?.scale === "minor"), moneyTextSchema(field, c)]);
    case "boolean":
      return z.boolean();
    case "date":
      return z.iso.date();
    case "datetime":
      return z.iso.datetime({ offset: true });
    case "enum":
      return enumSchema(field.enumValues ?? []);
    case "relation":
      return relationSchema(field, format);
    case "object":
      return field.fields === undefined
        ? z.record(z.string(), z.unknown())
        : nestedSchema(field.fields, format);
    case "translatable":
      return localizedSchema(field, format);
    case "list":
      return arraySchema(
        field.items === undefined ? z.unknown() : presentSchema(field.items, format),
        c,
      );
    case "file":
    case "image":
      return fileSchema(field);
    case "json":
      return z.unknown();
  }
}

function arraySchema(item: z.ZodType, c: FieldConstraints): z.ZodType {
  let schema = z.array(item);
  if (c.minItems !== undefined) schema = schema.min(c.minItems);
  if (c.maxItems !== undefined) schema = schema.max(c.maxItems);
  if (c.uniqueItems) {
    return schema.refine(
      (items) =>
        items.every((item, index) => items.findIndex((other) => isEqual(item, other)) === index),
      {
        params: customIssueParams("uniqueItems"),
      },
    );
  }
  return schema;
}

function valueSchema(field: FieldDef, format?: FormatIssue): z.ZodType {
  return scalarSchema(field.type, field, field.constraints ?? {}, format);
}

function isRequiredUpfront(field: FieldDef, mode: FormMode): boolean {
  return (
    mode === "create" &&
    field.required &&
    (field.default === undefined || field.defaultIn?.includes("create") === false) &&
    field.requiredWhen === undefined
  );
}

function rejectsEmptyString(field: FieldDef): boolean {
  return (
    field.required &&
    !field.nullable &&
    field.requiredWhen === undefined &&
    STRING_INPUT_TYPES.has(field.type)
  );
}

function emptyAsRequired(schema: z.ZodType, field: FieldDef, format?: FormatIssue): z.ZodType {
  const params = customIssueParams("required");
  return z
    .unknown()
    .superRefine((value, ctx) => {
      if (value !== "") return;
      ctx.addIssue({
        code: "custom",
        ...(format === undefined && { message: requiredMessage(field.name, format) }),
        params,
      });
    })
    .pipe(schema);
}

function presentSchema(field: FieldDef, format?: FormatIssue): z.ZodType {
  const schema = valueSchema(field, format);
  if (field.nullable) return schema.nullable();
  return rejectsEmptyString(field) ? emptyAsRequired(schema, field, format) : schema;
}

function blankAllowed(field: FieldDef, schema: z.ZodType): z.ZodType {
  if (field.required || !STRING_INPUT_TYPES.has(field.type)) return schema;
  if (!field.nullable) {
    return z.preprocess((value) => (value === "" || value === null ? undefined : value), schema);
  }
  return z.unknown().transform((value, ctx) => {
    if (value === "") return value;
    const result = schema.safeParse(value, { reportInput: true });
    if (result.success) return result.data;
    for (const issue of result.error.issues) ctx.addIssue({ ...issue, message: undefined });
    return z.NEVER;
  });
}

function fieldSchema(field: FieldDef, mode: FormMode, format?: FormatIssue): z.ZodType {
  const value = presentSchema(field, format);
  return isRequiredUpfront(field, mode) ? value : blankAllowed(field, value.optional()).optional();
}

function shapeSchema(field: FieldDef, mode: FormMode, format?: FormatIssue): z.ZodType {
  const schema = fieldSchema(field, mode, format);
  return field.visibleWhen === undefined ? schema : schema.optional();
}

function siblingFields(fields: readonly FieldDef[]): readonly FieldDef[] {
  return fields.map((field) => {
    const source = fields.find(
      (candidate) =>
        candidate.relation !== undefined &&
        "polymorphic" in candidate.relation &&
        candidate.relation.polymorphic.location === "siblings" &&
        candidate.relation.polymorphic.typeField === field.name,
    );
    const relation = source?.relation;
    return relation !== undefined && "polymorphic" in relation
      ? { ...field, type: "enum", enumValues: Object.keys(relation.polymorphic.resources) }
      : field;
  });
}

export function writableFields(resource: FieldSource): readonly FieldDef[] {
  return siblingFields(resource.fields).filter((field) => !field.readOnly);
}

function isHidden(field: FieldDef, values: Record<string, unknown>): boolean {
  return field.visibleWhen !== undefined && !evaluateRule(field.visibleWhen, values);
}

function stripHidden(
  values: Record<string, unknown>,
  fields: readonly FieldDef[],
): Record<string, unknown> {
  const hidden = new Set(fields.filter((f) => isHidden(f, values)).map((f) => f.name));
  return Object.fromEntries(Object.entries(values).filter(([name]) => !hidden.has(name)));
}

export function withoutHidden(
  values: Record<string, unknown>,
  fields: readonly FieldDef[],
): Record<string, unknown> {
  const stripped = stripHidden(values, fields);
  const changed = Object.keys(stripped).length !== Object.keys(values).length;
  return changed ? withoutHidden(stripped, fields) : stripped;
}

function isMissingForRule(value: unknown, mode: FormMode): boolean {
  if (mode === "update" && value === undefined) return false;
  return isEmptyValue(value);
}

function isMissingVisibleRequired(field: FieldDef, value: unknown, mode: FormMode): boolean {
  return field.visibleWhen !== undefined && isRequiredUpfront(field, mode) && value === undefined;
}

function isRequiredByRule(field: FieldDef, values: Record<string, unknown>): boolean {
  return field.requiredWhen !== undefined && evaluateRule(field.requiredWhen, values);
}

function ruleConstraints(
  field: FieldDef,
  value: unknown,
  values: Record<string, unknown>,
  ctx: z.RefinementCtx,
  format?: FormatIssue,
): void {
  const ruled = field.constraintsWhen?.find((entry) => evaluateRule(entry.when, values));
  if (ruled === undefined || isEmptyValue(value)) return;
  const constraints = { ...field.constraints, ...ruled.constraints };
  const result = presentSchema({ ...field, constraints }, format).safeParse(value);
  if (result.success) return;
  for (const issue of result.error.issues)
    ctx.addIssue({ ...issue, path: [field.name, ...issue.path], message: undefined });
}

type Values = Record<string, unknown>;

function valueOf(values: Values, name: string): unknown {
  return Object.hasOwn(values, name) ? values[name] : undefined;
}

function labelOf(fields: readonly FieldDef[], name: string): string {
  const field = fields.find((candidate) => candidate.name === name);
  return field === undefined ? name : (field.surfaces?.form?.label ?? field.label);
}

function crossIssue(ctx: z.RefinementCtx, name: string, code: string, other: string): void {
  ctx.addIssue({
    code: "custom",
    path: [name],
    params: { ...customIssueParams(code), other },
    message: undefined,
  });
}

const BOUNDS = [
  ["maximumFrom", 1],
  ["minimumFrom", -1],
] as const;

function crossChecks(
  field: FieldDef,
  values: Values,
  fields: readonly FieldDef[],
  ctx: z.RefinementCtx,
): void {
  const shown = fields.filter((candidate) => !isHidden(candidate, values));
  const filled = (name: string) =>
    shown.some((candidate) => candidate.name === name) && !isEmptyValue(valueOf(values, name));
  const own = filled(field.name);
  const rival = (field.exclusiveWith ?? []).find(filled);
  if (own && rival !== undefined) crossIssue(ctx, field.name, "exclusive", labelOf(fields, rival));
  const group = [field.name, ...(field.requiredTogether ?? [])];
  const first = group.find(filled);
  if (first !== undefined) {
    for (const name of group) {
      if (!filled(name) && shown.some((candidate) => candidate.name === name))
        crossIssue(ctx, name, "requiredTogether", labelOf(fields, first));
    }
  }
  const amount = own ? exactOf(valueOf(values, field.name)) : undefined;
  if (amount === undefined) return;
  for (const [key, side] of BOUNDS) {
    const other = field[key];
    const limit = other === undefined ? undefined : exactOf(valueOf(values, other));
    if (other !== undefined && limit !== undefined && compareExact(amount, limit) * side > 0)
      crossIssue(ctx, field.name, key, labelOf(fields, other));
  }
}

function ruleChecks(fields: readonly FieldDef[], mode: FormMode, format?: FormatIssue) {
  return (values: unknown, ctx: z.RefinementCtx) => {
    if (!isRecord(values)) return;
    for (const field of fields) {
      if (isHidden(field, values)) continue;
      const value = Object.hasOwn(values, field.name) ? values[field.name] : undefined;
      ruleConstraints(field, value, values, ctx, format);
      crossChecks(field, values, fields, ctx);
      const missingByRule = isRequiredByRule(field, values) && isMissingForRule(value, mode);
      if (missingByRule || isMissingVisibleRequired(field, value, mode)) {
        ctx.addIssue({
          code: "custom",
          path: [field.name],
          params: customIssueParams("required"),
          ...(format === undefined && { message: requiredMessage(field.name, format) }),
        });
      }
    }
  };
}

export function formFieldSchemas(
  resource: FieldSource,
  mode: FormMode,
  format?: FormatIssue,
): Record<string, z.ZodType> {
  return Object.fromEntries(
    writableFields(resource).map((field) => [field.name, fieldSchema(field, mode, format)]),
  );
}

export function buildFormSchema(
  resource: FieldSource,
  mode: FormMode,
  format?: FormatIssue,
): z.ZodType<Record<string, unknown>> {
  const fields = writableFields(resource);
  const fieldSchemas = Object.fromEntries(
    fields.map((field) => [field.name, shapeSchema(field, mode, format)]),
  );
  const negates = new Set(
    fields.filter((field) => field.transform === "negate").map((field) => field.name),
  );
  return z.preprocess(
    (input) => (isRecord(input) ? withoutHidden(input, fields) : input),
    z
      .object(fieldSchemas)
      .passthrough()
      .superRefine(ruleChecks(fields, mode, format), { when: () => true })
      .transform((values) =>
        Object.fromEntries(
          Object.entries(values)
            .filter(([name]) => Object.hasOwn(fieldSchemas, name))
            .map(([name, value]) => [name, negates.has(name) ? negated(value) : value]),
        ),
      ),
  );
}

export function serverFieldSchemas(resource: FieldSource): Record<string, z.ZodType> {
  return Object.fromEntries(writableFields(resource).map((field) => [field.name, z.unknown()]));
}

export function buildServerFormSchema(resource: FieldSource): z.ZodType<Record<string, unknown>> {
  const fields = writableFields(resource);
  return z.preprocess(
    (input) => (isRecord(input) ? withoutHidden(input, fields) : input),
    z.record(z.string(), z.unknown()),
  );
}

function defaultOf(field: FieldDef): unknown {
  return field.type === "date"
    ? (relativeDate(field.default) ?? structuredClone(field.default))
    : structuredClone(field.default);
}

export function formDefaults(resource: FieldSource): Record<string, unknown> {
  return Object.fromEntries(
    writableFields(resource)
      .filter((field) => field.default !== undefined)
      .map((field) => [field.name, defaultOf(field)]),
  );
}
