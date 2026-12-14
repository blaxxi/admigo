import { relay } from "./conventions.js";
import { AdminError } from "../errors.js";
import type { AdminErrorKind } from "../errors.js";
import { isRecord } from "../primitives/value.js";

const KINDS: Readonly<Record<string, AdminErrorKind>> = {
  UNAUTHENTICATED: "unauthorized",
  UNAUTHORIZED: "unauthorized",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "notFound",
  VALIDATION: "validation",
  BAD_USER_INPUT: "validation",
  GRAPHQL_VALIDATION_FAILED: "server",
  GRAPHQL_PARSE_FAILED: "server",
  CONFLICT: "conflict",
  INVALID_TRANSITION: "conflict",
};
const STATUSES: Partial<Record<AdminErrorKind, number>> = {
  unauthorized: 401,
  forbidden: 403,
  notFound: 404,
  validation: 422,
  conflict: 409,
};

export function responseError(message: string): AdminError {
  return new AdminError("server", message, { delivery: "sent" });
}

export function graphqlError(
  raw: unknown,
  payload = false,
  inputArguments: readonly string[] = [relay.input],
): AdminError | undefined {
  if (!Array.isArray(raw))
    return raw === undefined ? undefined : responseError("Malformed GraphQL errors");
  if (raw.length === 0) return;
  const entries = raw.filter(isRecord);
  if (
    entries.length !== raw.length ||
    entries.some((entry) => typeof entry["message"] !== "string")
  )
    return responseError("Malformed GraphQL errors");
  const drift = entries.some((e) => {
    const extensions = isRecord(e["extensions"]) ? e["extensions"] : {};
    return ["GRAPHQL_VALIDATION_FAILED", "GRAPHQL_PARSE_FAILED"].includes(
      String(extensions["code"]),
    );
  });
  if (drift)
    return new AdminError(
      "server",
      `GraphQL schema drift; run introspect --refresh: ${entries.map((e) => String(e["message"])).join("; ")}`,
      { delivery: "answered" },
    );
  if (!payload && entries.every((e) => e["message"] === "Cursor is invalid for this query"))
    return new AdminError("validation", "Cursor is invalid for this query", {
      delivery: "answered",
      fieldErrors: { after: ["Cursor is invalid for this query"] },
    });
  const codes = entries.map((e) => {
    const extensions = isRecord(e["extensions"]) ? e["extensions"] : {};
    const code = e["code"] ?? extensions["code"];
    return typeof code === "string" ? code : undefined;
  });
  const kinds = codes.map((code) => (code === undefined ? undefined : KINDS[code]));
  const code = codes.find((candidate) => candidate !== undefined);
  if (!payload && kinds.some((kind) => kind === undefined))
    return responseError(entries.map((entry) => String(entry["message"])).join("; "));
  const kind =
    kinds.find((k) => k !== undefined && k !== "validation") ??
    kinds[0] ??
    (payload ? "validation" : "server");
  const fields = new Map<string, string[]>();
  const form: string[] = [];
  for (const entry of entries) {
    const extensions = isRecord(entry["extensions"]) ? entry["extensions"] : {};
    const rawPath =
      entry["field"] ?? extensions["field"] ?? (payload ? entry["path"] : extensions["path"]);
    const path = Array.isArray(rawPath)
      ? rawPath.join(".")
      : typeof rawPath === "string"
        ? rawPath
        : undefined;
    const message =
      typeof entry["message"] === "string" ? entry["message"] : "GraphQL request failed";
    if (path) {
      const prefix = inputArguments.find((arg) => path.startsWith(`${arg}.`));
      const key = prefix ? path.slice(prefix.length + 1) : path;
      fields.set(key, [...(fields.get(key) ?? []), message]);
    } else form.push(message);
  }
  return new AdminError(
    kind,
    entries.map((e) => String(e["message"] ?? "GraphQL request failed")).join("; "),
    {
      delivery: payload || kind !== "server" ? "answered" : "sent",
      ...(STATUSES[kind] !== undefined && { status: STATUSES[kind] }),
      ...(fields.size && { fieldErrors: Object.fromEntries(fields) }),
      ...(form.length && { formError: form.join("; ") }),
      ...(code !== undefined && { code }),
    },
  );
}

export function payloadError(
  value: unknown,
  fields: readonly string[] = ["errors", relay.userErrors],
  inputArguments?: readonly string[],
): AdminError | undefined {
  if (!isRecord(value)) return;
  const errors: unknown[] = [];
  for (const field of fields) {
    const entries = value[field];
    if (entries === undefined) continue;
    if (!Array.isArray(entries)) return responseError("Malformed GraphQL errors");
    errors.push(...entries);
  }
  return graphqlError(errors, true, inputArguments);
}
