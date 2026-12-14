import { z } from "zod";
import { AdminError } from "../errors.js";
import { isAbsentQueryValue } from "./query-string.js";

const LIST_SEPARATOR = ",";

const queryValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.union([z.string(), z.number(), z.boolean()])),
]);

const metaSchema = z.object({
  headers: z.record(z.string(), z.string()).optional(),
  locale: z.string().min(1).optional(),
  query: z.record(z.string(), z.unknown()).optional(),
});

interface RequestMeta {
  readonly headers: Readonly<Record<string, string>>;
  readonly query: ReadonlyMap<string, string>;
}

const NO_META: RequestMeta = { headers: {}, query: new Map() };

function parseQuery(query: Readonly<Record<string, unknown>>): Map<string, string> {
  const params = new Map<string, string>();
  for (const [name, value] of Object.entries(query)) {
    if (isAbsentQueryValue(value)) continue;
    const parsed = queryValueSchema.safeParse(value);
    if (!parsed.success) {
      throw new AdminError("server", `Request meta query "${name}" must be a scalar or a list`);
    }
    const text = Array.isArray(parsed.data) ? parsed.data.join(LIST_SEPARATOR) : parsed.data;
    params.set(name, String(text));
  }
  return params;
}

export function readRequestMeta(meta: Readonly<Record<string, unknown>> | undefined): RequestMeta {
  if (meta === undefined) return NO_META;
  const parsed = metaSchema.safeParse(meta);
  if (!parsed.success) {
    throw new AdminError("server", `Invalid request meta: ${z.prettifyError(parsed.error)}`, {
      cause: parsed.error,
    });
  }
  const { headers = {}, locale, query = {} } = parsed.data;
  return {
    headers: locale === undefined ? headers : { "Accept-Language": locale, ...headers },
    query: parseQuery(query),
  };
}

function appendQuery(url: string, query: ReadonlyMap<string, string>): string {
  if (query.size === 0) return url;
  const extra = new URLSearchParams([...query]).toString();
  return url.includes("?") ? `${url}&${extra}` : `${url}?${extra}`;
}

function segmentName(segment: string): string {
  const [name] = new URLSearchParams(segment).keys();
  return name ?? "";
}

function withoutParams(url: string, names: ReadonlySet<string>): string {
  const queryStart = url.indexOf("?");
  if (queryStart === -1) return url;
  const kept = url
    .slice(queryStart + 1)
    .split("&")
    .filter((segment) => segment !== "" && !names.has(segmentName(segment)));
  const path = url.slice(0, queryStart);
  return kept.length === 0 ? path : `${path}?${kept.join("&")}`;
}

export function replaceQuery(url: string, query: ReadonlyMap<string, string>): string {
  return appendQuery(withoutParams(url, new Set(query.keys())), query);
}

export function appendMissingQuery(url: string, query: Readonly<Record<string, string>>): string {
  const queryStart = url.indexOf("?");
  const present = new URLSearchParams(queryStart === -1 ? "" : url.slice(queryStart + 1));
  const missing = Object.entries(query).filter(([name]) => !present.has(name));
  return appendQuery(url, new Map(missing));
}
