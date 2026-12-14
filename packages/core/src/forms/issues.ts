import type { z } from "zod";
import type { FieldDef } from "../model/index.js";
import { fillTemplate } from "../rules/template.js";
import type { FormatIssue, FormIssue, FormIssueCode } from "./types.js";

type RawIssue = z.core.$ZodRawIssue;
type Described = Pick<FormIssue, "code" | "params">;
type FieldLookup = ReadonlyMap<string, FieldDef>;

const REQUIRED_MESSAGE = "Required";
const CUSTOM_CODE_PARAM = "code";
const REQUIRED: Described = { code: "required", params: {} };
const TYPE: Described = { code: "type", params: {} };
const CUSTOM: Described = { code: "custom", params: {} };
const NOT_AN_OBJECT: FormIssue = { code: "type", field: "", params: { expected: "object" } };
const ITEM_ORIGINS: ReadonlySet<string> = new Set(["array", "set"]);

export function customIssueParams(code: FormIssueCode): Record<string, string> {
  return { [CUSTOM_CODE_PARAM]: code };
}

type NumberBound = "minimum" | "maximum" | "exclusiveMinimum" | "exclusiveMaximum";

function numberBound(inclusive: boolean | undefined, side: "min" | "max"): NumberBound {
  if (inclusive === false) return side === "min" ? "exclusiveMinimum" : "exclusiveMaximum";
  return side === "min" ? "minimum" : "maximum";
}

function boundIssue(
  bound: {
    readonly origin: string;
    readonly inclusive?: boolean | undefined;
    readonly limit: number;
  },
  side: "min" | "max",
  field: FieldDef | undefined,
): Described {
  const params = { limit: bound.limit };
  if (bound.origin === "string")
    return { code: side === "min" ? "minLength" : "maxLength", params };
  if (ITEM_ORIGINS.has(bound.origin)) {
    return { code: side === "min" ? "minItems" : "maxItems", params };
  }
  const code = numberBound(bound.inclusive, side);
  const limits = [field?.constraints, ...(field?.constraintsWhen ?? []).map((c) => c.constraints)];
  return limits.some((own) => own?.[code] === bound.limit) ? { code, params } : TYPE;
}

function customCode(params: Readonly<Record<string, unknown>> | undefined): FormIssueCode {
  const code = params?.[CUSTOM_CODE_PARAM];
  return typeof code === "string" ? code : "custom";
}

function customParams(params: Readonly<Record<string, unknown>> | undefined): FormIssue["params"] {
  return Object.fromEntries(
    Object.entries(params ?? {}).filter(
      (entry): entry is [string, string | number] =>
        entry[0] !== CUSTOM_CODE_PARAM &&
        (typeof entry[1] === "string" || typeof entry[1] === "number"),
    ),
  );
}

function fileParams(code: FormIssueCode, field: FieldDef | undefined): FormIssue["params"] {
  const limits = field?.file;
  if (code === "maxBytes" && limits?.maxBytes !== undefined) return { limit: limits.maxBytes };
  if (code === "fileType" && limits?.accept !== undefined)
    return { types: limits.accept.join(", ") };
  return {};
}

function patternParams(field: FieldDef | undefined): FormIssue["params"] {
  const pattern = field?.constraints?.pattern;
  return pattern === undefined ? {} : { pattern };
}

function describe(issue: RawIssue, field: FieldDef | undefined): Described {
  switch (issue.code) {
    case "invalid_type":
    case "invalid_union":
    case "invalid_key":
    case "invalid_element":
      return TYPE;
    case "too_small":
      return boundIssue({ ...issue, limit: Number(issue.minimum) }, "min", field);
    case "too_big":
      return boundIssue({ ...issue, limit: Number(issue.maximum) }, "max", field);
    case "invalid_format":
      return issue.format === "regex"
        ? { code: "pattern", params: patternParams(field) }
        : { code: "format", params: { format: issue.format } };
    case "invalid_value":
      return { code: "enum", params: { values: issue.values.map(String).join(", ") } };
    case "not_multiple_of":
      return { code: "multipleOf", params: { divisor: issue.divisor } };
    case "custom": {
      const code = customCode(issue.params);
      return { code, params: { ...customParams(issue.params), ...fileParams(code, field) } };
    }
    case "unrecognized_keys":
      return CUSTOM;
    default:
      issue satisfies never;
      return CUSTOM;
  }
}

function expectedType(field: FieldDef | undefined): FormIssue["params"] {
  if (field === undefined) return {};
  return { expected: field.type };
}

function isMissing(value: unknown): boolean {
  return value === undefined || value === null;
}

function resolve(issue: RawIssue, field: FieldDef | undefined): Described {
  const described = describe(issue, field);
  if (described.code !== "type" && described.code !== "enum") return described;
  if (isMissing(issue.input)) return REQUIRED;
  if (described.code === "enum") return described;
  return { code: "type", params: expectedType(field) };
}

function fieldAt(path: readonly PropertyKey[], fields: FieldLookup): FieldDef | undefined {
  let field = fields.get(String(path[0]));
  for (const segment of path.slice(1)) {
    const child = field?.fields?.find((candidate) => candidate.name === String(segment));
    if (child !== undefined) field = child;
    else if (field?.items !== undefined) field = field.items;
    else return field;
  }
  return field;
}

function message(
  format: FormatIssue | undefined,
  issue: RawIssue,
  path: readonly PropertyKey[],
  fields: FieldLookup,
): string | undefined {
  const field = fieldAt(path, fields);
  const described: FormIssue = { ...resolve(issue, field), field: path.map(String).join(".") };
  const own = field?.messages?.[described.code];
  if (own !== undefined) return fillTemplate(own, described.params) ?? own;
  return format?.(described);
}

function worded(field: FieldDef): boolean {
  return (
    field.messages !== undefined ||
    (field.fields ?? []).some(worded) ||
    (field.items !== undefined && worded(field.items))
  );
}

export function issueMessages(
  format: FormatIssue | undefined,
  fields: readonly FieldDef[],
  bound?: string,
): z.core.$ZodErrorMap | undefined {
  if (format === undefined && !fields.some(worded)) return undefined;
  const lookup: FieldLookup = new Map(fields.map((field) => [field.name, field]));
  return (issue) => {
    const path = issue.path ?? [];
    const [first] = path;
    if (bound !== undefined) return message(format, issue, [bound, ...path], lookup);
    if (first === undefined) return format?.(NOT_AN_OBJECT);
    return message(format, issue, path, lookup);
  };
}

export function requiredMessage(field: string, format: FormatIssue | undefined): string {
  return format === undefined ? REQUIRED_MESSAGE : format({ ...REQUIRED, field });
}
