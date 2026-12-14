import { AdminError } from "../errors.js";
import type { AdminErrorKind } from "../errors.js";
import { isRecord } from "../primitives/value.js";
import type { ResourceDef } from "../model/index.js";

interface ErrorContext {
  readonly method?: string;
  readonly keyLookup?: boolean;
  readonly fields?: readonly string[];
}

export function responseError(
  status: number,
  body: unknown,
  resource?: ResourceDef,
  context: ErrorContext = {},
): AdminError {
  const data = isRecord(body) ? body : {};
  const code = typeof data["code"] === "string" ? data["code"] : "";
  let message = typeof data["message"] === "string" ? data["message"] : `HTTP ${status}`;
  const details = typeof data["details"] === "string" ? data["details"] : "";
  const kinds: Record<number, AdminErrorKind> = {
    400: "validation",
    401: "unauthorized",
    403: "forbidden",
    404: "notFound",
    409: "conflict",
    422: "validation",
  };
  let kind = kinds[status] ?? "server";
  if (code === "23505" || code === "23503") kind = "conflict";
  if (code === "23503" && ["POST", "PATCH"].includes(context.method ?? "")) kind = "validation";
  if (code === "23514" || code === "23502" || code === "22P02") kind = "validation";
  if (code === "22P02" && context.method === "GET" && context.keyLookup) kind = "notFound";
  if (["PGRST100", "PGRST123", "PGRST204"].includes(code)) kind = "unsupported";
  if (["42703", "42883"].includes(code)) kind = "server";
  if (code === "PGRST116")
    kind = Number(/(\d+) rows/.exec(details)?.[1] ?? 0) > 1 ? "server" : "notFound";
  if (code === "PGRST124") {
    kind = "conflict";
    message = "Selection changed since it was counted";
  }
  if (code === "42501") kind = status === 401 ? "unauthorized" : "forbidden";
  if (code === "PGRST301" || code === "PGRST302" || code === "PGRST303") kind = "unauthorized";
  if (code === "PGRST202" || code === "PGRST205") kind = "notFound";
  const columns =
    /Key \(([^)]+)\)/
      .exec(details)?.[1]
      ?.split(",")
      .map((s) => s.trim().replace(/^"|"$/g, "")) ?? [];
  const column = /column "([^"]+)"/.exec(message)?.[1];
  if (column) columns.push(column);
  const constraint = /constraint "([^"]+)"/.exec(message)?.[1];
  if (constraint && resource) {
    const matches = resource.fields.filter(
      (f) => constraint === `${resource.name}_${f.name}_check`,
    );
    columns.push(...matches.map((f) => f.name));
  }
  if (code === "22P02" && kind === "validation" && !columns.length) {
    if (context.fields?.length) columns.push(...context.fields);
    else if (context.keyLookup && resource) columns.push(...(resource.key ?? [resource.idField]));
  }
  const known = columns.filter((col) => !resource || resource.fields.some((f) => f.name === col));
  const fieldErrors = Object.fromEntries(known.map((col) => [col, [message]]));
  return new AdminError(kind, message, {
    status,
    delivery: status === 502 || status === 504 ? "sent" : "answered",
    cause: body,
    ...(code !== "" && { code }),
    ...(known.length ? { fieldErrors } : kind === "validation" ? { formError: message } : {}),
  });
}
