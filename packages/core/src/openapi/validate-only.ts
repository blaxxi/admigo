import { z } from "zod";
import type { ShapeOf } from "../internal/mirror.js";
import { AdminError } from "../errors.js";
import { hasForbiddenValueCharacter, isByteString, isHeaderName } from "../transport/header.js";
import type { RestValidateOnly } from "./mapping-types.js";
import { VALIDATE_ONLY_PRESETS } from "./validate-only-presets.js";

interface ValidateOnlyParts {
  readonly headers: Readonly<Record<string, string>>;
  readonly query: ReadonlyMap<string, string>;
}

const SETTING_PATH = "RestAdapterOptions.validateOnly";
const DEFAULT_FIELD_SEPARATOR = ",";

const RECORD_SETTINGS = new Set<PropertyKey>(["headers", "query"]);

const headerNameSchema = z.string().refine(isHeaderName, "Must be a valid HTTP header name");

const headerTextSchema = z
  .string()
  .min(1)
  .refine(
    (value) => isByteString(value) && !hasForbiddenValueCharacter(value),
    "Must be a byte string without line breaks or NUL",
  );

function hasMarker(settings: RestValidateOnly): boolean {
  const markers = { ...settings.headers, ...settings.query };
  return Object.keys(markers).length > 0;
}

function fieldsAvoidMarkers(settings: RestValidateOnly): boolean {
  const target = settings.fields;
  if (target === undefined) return true;
  if ("param" in target) return !Object.hasOwn(settings.query ?? {}, target.param);
  const header = target.header.toLowerCase();
  return Object.keys(settings.headers ?? {}).every((name) => name.toLowerCase() !== header);
}

const restValidateOnlySchema = z
  .strictObject({
    headers: z.record(headerNameSchema, headerTextSchema).optional(),
    query: z.record(z.string().min(1), z.string().min(1)).optional(),
    fields: z
      .union([
        z.strictObject({ header: headerNameSchema }),
        z.strictObject({ param: z.string().min(1) }),
      ])
      .optional(),
    fieldSeparator: headerTextSchema.optional(),
    confirm: z.strictObject({ header: headerNameSchema, value: headerTextSchema.optional() }),
  } satisfies ShapeOf<RestValidateOnly>)
  .refine(hasMarker, "Must declare at least one header or query marker")
  .refine(fieldsAvoidMarkers, {
    message: "Must not name a marker header or query param",
    path: ["fields"],
  });

function issueDetail(issue: z.core.$ZodIssue): string {
  const [first] = issue.path;
  const shown = first !== undefined && RECORD_SETTINGS.has(first) ? [first] : issue.path;
  if (shown.length === 0) return issue.message;
  return `${shown.map(String).join(".")}: ${issue.message}`;
}

function invalidSetting(error: z.ZodError): AdminError {
  const detail = error.issues.map(issueDetail).join("; ");
  return new AdminError("server", `Invalid ${SETTING_PATH}: ${detail}`);
}

function presetNamed(name: string): RestValidateOnly {
  const preset = Object.hasOwn(VALIDATE_ONLY_PRESETS, name)
    ? VALIDATE_ONLY_PRESETS[name]
    : undefined;
  if (preset === undefined) {
    throw new AdminError("server", `Unknown ${SETTING_PATH} preset "${name}"`);
  }
  return preset;
}

export function resolveValidateOnly(
  setting: string | Readonly<Record<string, unknown>> | undefined,
): RestValidateOnly | undefined {
  if (setting === undefined) return undefined;
  if (typeof setting === "string") return presetNamed(setting);
  const parsed = restValidateOnlySchema.safeParse(setting);
  if (parsed.success) return parsed.data;
  throw invalidSetting(parsed.error);
}

function fieldParts(
  settings: RestValidateOnly,
  fields: readonly string[] | undefined,
): ValidateOnlyParts {
  const { fields: target } = settings;
  if (target === undefined || fields === undefined || fields.length === 0) {
    return { headers: {}, query: new Map() };
  }
  const value = fields.join(settings.fieldSeparator ?? DEFAULT_FIELD_SEPARATOR);
  return "header" in target
    ? { headers: { [target.header]: value }, query: new Map() }
    : { headers: {}, query: new Map([[target.param, value]]) };
}

export function validateOnlyParts(
  settings: RestValidateOnly,
  fields: readonly string[] | undefined,
): ValidateOnlyParts {
  const listed = fieldParts(settings, fields);
  return {
    headers: { ...settings.headers, ...listed.headers },
    query: new Map([...Object.entries(settings.query ?? {}), ...listed.query]),
  };
}

export function isConfirmed(settings: RestValidateOnly, headers: Headers): boolean {
  const { header, value } = settings.confirm;
  const answered = headers.get(header);
  if (answered === null) return false;
  return value === undefined || answered.toLowerCase() === value.toLowerCase();
}

export function unconfirmedValidation(status: number): AdminError {
  return new AdminError(
    "server",
    "The API answered a validate-only request without confirming it; the data may have been saved",
    { delivery: "answered", status },
  );
}
