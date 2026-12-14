import { AdminError } from "../errors.js";
import type { AdminErrorDelivery, AdminErrorKind } from "../errors.js";
import { isRecord } from "../primitives/value.js";
import { DEFAULT_ERROR_FORMAT } from "./conventions.js";
import type { ErrorFormat, ErrorFormatOverrides } from "./mapping-types.js";

const VALIDATION_MESSAGE = "Validation failed";
const FORM_ERROR_SEPARATOR = "; ";
const FIELD_PATH_SEPARATOR = ".";
const BAD_REQUEST = 400;
const UNPROCESSABLE = 422;

type ErrorBody = Record<string, unknown>;
type FieldErrors = Record<string, string[]>;

const HTTP_KINDS: Readonly<Record<number, AdminErrorKind>> = {
  401: "unauthorized",
  403: "forbidden",
  404: "notFound",
  409: "conflict",
  422: "validation",
};

const UNANSWERED_STATUSES = new Set([502, 504]);

export function deliveryForStatus(status: number): AdminErrorDelivery {
  return UNANSWERED_STATUSES.has(status) ? "sent" : "answered";
}

export function errorFormatOf(overrides: ErrorFormatOverrides = {}): ErrorFormat {
  return { ...DEFAULT_ERROR_FORMAT, ...overrides };
}

export function kindForStatus(status: number, format: ErrorFormat): AdminErrorKind {
  const key = String(status);
  const declared = Object.hasOwn(format.statusKinds, key) ? format.statusKinds[key] : undefined;
  return declared ?? HTTP_KINDS[status] ?? "server";
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isNestedError(value: unknown): value is Record<string, unknown> | unknown[] {
  return isRecord(value) || Array.isArray(value);
}

function childPath(prefix: string, key: string): string {
  return prefix === "" ? key : `${prefix}${FIELD_PATH_SEPARATOR}${key}`;
}

function flattenFieldErrors(value: unknown, path: string): [string, string[]][] {
  if (isRecord(value)) {
    return Object.entries(value).flatMap(([key, child]) =>
      flattenFieldErrors(child, childPath(path, key)),
    );
  }
  if (!Array.isArray(value)) return [[path, [String(value)]]];
  const texts = value.filter((item) => !isNestedError(item)).map((item) => String(item));
  const nested = value.flatMap((item, index) =>
    isNestedError(item) ? flattenFieldErrors(item, childPath(path, String(index))) : [],
  );
  return texts.length === 0 ? nested : [[path, texts], ...nested];
}

function startsWith(segments: readonly string[], prefix: readonly string[]): boolean {
  return prefix.length <= segments.length && prefix.every((part, i) => segments[i] === part);
}

function pointerToField(pointer: string, format: ErrorFormat): string {
  const segments = pointer
    .replace(/^#/, "")
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.replaceAll("~1", "/").replaceAll("~0", "~"));
  const prefix = format.pointerPrefixes.find((candidate) => startsWith(segments, candidate));
  return segments.slice(prefix?.length ?? 0).join(FIELD_PATH_SEPARATOR);
}

function firstString(entry: ErrorBody, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = Object.hasOwn(entry, key) ? entry[key] : undefined;
    if (typeof value === "string" && value !== "") return value;
  }
  return undefined;
}

function stringAt(entry: ErrorBody, path: readonly string[]): string | undefined {
  const [head, ...rest] = path;
  if (head === undefined) return undefined;
  if (rest.length === 0) return firstString(entry, [head]);
  const child = Object.hasOwn(entry, head) ? entry[head] : undefined;
  return isRecord(child) ? stringAt(child, rest) : undefined;
}

function entryField(entry: ErrorBody, format: ErrorFormat): string | undefined {
  const pointer = format.entryPointerPaths
    .map((path) => stringAt(entry, path))
    .find((value) => value !== undefined);
  const field =
    pointer === undefined
      ? firstString(entry, format.entryFieldKeys)
      : pointerToField(pointer, format);
  return field === "" ? undefined : field;
}

function arrayEntries(errors: unknown[], format: ErrorFormat): [string, string[]][] {
  const grouped = new Map<string, string[]>();
  for (const entry of errors) {
    if (!isRecord(entry)) continue;
    const field = entryField(entry, format);
    if (field === undefined) continue;
    const detail = firstString(entry, format.entryMessageKeys) ?? VALIDATION_MESSAGE;
    grouped.set(field, [...(grouped.get(field) ?? []), detail]);
  }
  return [...grouped];
}

function pointerlessMessages(errors: unknown, format: ErrorFormat): string[] {
  if (!Array.isArray(errors)) return [];
  return errors.flatMap((entry) => {
    if (!isRecord(entry) || entryField(entry, format) !== undefined) return [];
    const text = firstString(entry, format.entryFormMessageKeys);
    return text === undefined ? [] : [text];
  });
}

function readFieldErrors(errors: unknown, format: ErrorFormat): FieldErrors | undefined {
  const entries = Array.isArray(errors)
    ? arrayEntries(errors, format)
    : isRecord(errors)
      ? flattenFieldErrors(errors, "")
      : [];
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

function formLevelMessages(fieldErrors: FieldErrors, format: ErrorFormat): string[] {
  return format.formErrorKeys.flatMap((key) =>
    Object.hasOwn(fieldErrors, key) ? (fieldErrors[key] ?? []) : [],
  );
}

function withoutFormLevelKeys(
  fieldErrors: FieldErrors | undefined,
  format: ErrorFormat,
): FieldErrors | undefined {
  if (fieldErrors === undefined) return undefined;
  const entries = Object.entries(fieldErrors).filter(
    ([key]) => !format.formErrorKeys.includes(key),
  );
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

function joinMessages(messages: string[]): string | undefined {
  return messages.length === 0 ? undefined : messages.join(FORM_ERROR_SEPARATOR);
}

function errorsOf(body: ErrorBody | undefined, format: ErrorFormat): unknown {
  return body !== undefined && Object.hasOwn(body, format.errorsKey)
    ? body[format.errorsKey]
    : undefined;
}

function resolveFormError(
  body: ErrorBody | undefined,
  fieldErrors: FieldErrors | undefined,
  format: ErrorFormat,
): string | undefined {
  const candidates = [
    joinMessages(formLevelMessages(fieldErrors ?? {}, format)),
    joinMessages(pointerlessMessages(errorsOf(body, format), format)),
    body && firstString(body, format.formMessageKeys),
    fieldErrors && body && firstString(body, format.validationMessageKeys),
  ];
  return candidates.find((candidate) => candidate !== undefined);
}

async function readBody(res: Response): Promise<ErrorBody | undefined> {
  let text: string;
  try {
    text = await res.text();
  } catch {
    text = "";
  }
  const parsed = text === "" ? undefined : parseJson(text);
  return isRecord(parsed) ? parsed : undefined;
}

export async function toAdminError(
  res: Response,
  overrides?: ErrorFormatOverrides,
): Promise<AdminError> {
  const format = errorFormatOf(overrides);
  const status = res.status;
  const body = await readBody(res);
  const message = body && firstString(body, format.messageKeys);
  const code = body && format.codePaths.map((path) => stringAt(body, path)).find(Boolean);
  const fieldErrors = readFieldErrors(errorsOf(body, format), format);
  if (status === UNPROCESSABLE || (status === BAD_REQUEST && fieldErrors)) {
    const visibleFieldErrors = withoutFormLevelKeys(fieldErrors, format);
    const formError = resolveFormError(body, fieldErrors, format);
    return new AdminError("validation", message ?? VALIDATION_MESSAGE, {
      status,
      delivery: deliveryForStatus(status),
      ...(visibleFieldErrors && { fieldErrors: visibleFieldErrors }),
      ...(formError !== undefined && { formError }),
      ...(code !== undefined && { code }),
    });
  }
  return new AdminError(kindForStatus(status, format), message ?? `HTTP ${status}`, {
    status,
    delivery: deliveryForStatus(status),
    ...(code !== undefined && { code }),
  });
}
