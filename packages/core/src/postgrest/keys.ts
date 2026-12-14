import { AdminError } from "../errors.js";
import { isRecord } from "../primitives/value.js";
import type { Id, PlainRecord, ResourceDef } from "../model/index.js";
import type { ResourceOptions } from "./types.js";
import { compositeKeyParts } from "../primitives/id.js";
import { unsupported } from "../internal/unsupported.js";

const QUERY_CONTROLS = new Set([
  "select",
  "order",
  "limit",
  "offset",
  "and",
  "or",
  "not",
  "columns",
  "on_conflict",
]);

export function identifier(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name) || QUERY_CONTROLS.has(name))
    unsupported(`Unsupported PostgREST identifier: ${name}`);
  return name;
}

export function idValue(value: unknown): Id {
  if (
    (typeof value === "string" && value !== "") ||
    (typeof value === "number" &&
      Number.isFinite(value) &&
      Math.abs(value) <= Number.MAX_SAFE_INTEGER)
  )
    return value;
  return unsupported("Record id must be a nonempty string or finite number");
}

export function quoted(value: unknown): string {
  if (typeof value === "string") return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  if ((typeof value === "number" && Number.isFinite(value)) || typeof value === "boolean")
    return String(value);
  return unsupported("Expected a scalar filter value");
}

export function primaryKey(r: ResourceDef, settings: ResourceOptions): readonly string[] {
  const key = settings.primaryKey ?? r.key ?? [r.idField];
  if (key.includes("_postgrestId")) unsupported(`Missing primary key metadata for ${r.name}`);
  if (key.length === 1 && key[0] !== r.idField)
    unsupported(`Primary key does not match record identity for ${r.name}`);
  if (!key.length) unsupported(`No primary key for ${r.name}`);
  if (key.length > 1 && key.includes(r.idField))
    unsupported(`Composite record identity overwrites a primary key for ${r.name}`);
  key.forEach(identifier);
  return key;
}

function compositeParts(id: Id, size: number): readonly Id[] {
  const parts = compositeKeyParts(id);
  return parts?.length === size ? parts : unsupported("Invalid composite record id");
}

export function keyFilter(
  r: ResourceDef,
  settings: ResourceOptions,
  ids: readonly Id[],
  exclude = false,
): URLSearchParams {
  const key = primaryKey(r, settings);
  ids.forEach(idValue);
  if (key.length === 1)
    return new URLSearchParams({
      [key[0]!]: `${exclude ? "not." : ""}in.(${ids.map(quoted).join(",")})`,
    });
  const expressions = ids.map((id) => {
    const values = compositeParts(id, key.length);
    return `and(${key.map((col, i) => `${col}.eq.${quoted(idValue(values[i]))}`).join(",")})`;
  });
  return new URLSearchParams({ [exclude ? "not.or" : "or"]: `(${expressions.join(",")})` });
}

export function decodeRows(
  body: unknown,
  r: ResourceDef,
  settings: ResourceOptions,
): PlainRecord[] {
  if (!Array.isArray(body) || !body.every(isRecord))
    throw new AdminError("server", "Expected a PostgREST record array", { delivery: "sent" });
  const key = settings.primaryKey ?? r.key ?? [r.idField];
  try {
    return body.map((row) => {
      for (const field of r.fields) {
        if (
          field.type === "integer" &&
          typeof row[field.name] === "number" &&
          !Number.isSafeInteger(row[field.name])
        )
          throw new Error("Integer exceeds JavaScript safe precision; expose it as text");
      }
      const values = key.map((col) => idValue(row[col]));
      return key.length > 1 ? { ...row, [r.idField]: JSON.stringify(values) } : row;
    });
  } catch (cause) {
    throw new AdminError("server", "Response has missing or invalid primary keys", {
      cause,
      delivery: "sent",
    });
  }
}

export function totalFrom(headers: Headers): number | undefined {
  const range = headers.get("Content-Range");
  if (range === null) return undefined;
  const match = /^(?:\d+-\d+|\*)\/(\d+|\*)$/.exec(range);
  if (!match || (match[1] !== "*" && !Number.isSafeInteger(Number(match[1]))))
    throw new AdminError("server", "Invalid PostgREST Content-Range", { delivery: "sent" });
  return match[1] === "*" ? undefined : Number(match[1]);
}

export function identity(r: ResourceDef, settings: ResourceOptions, id: Id): string {
  const key = primaryKey(r, settings);
  const canonical = (value: unknown, index: number) => {
    const field = r.fields.find((f) => f.name === key[index]);
    return field?.format === "uuid" ? String(value).toLowerCase() : String(value);
  };
  if (key.length === 1) return canonical(id, 0);
  return JSON.stringify(compositeParts(id, key.length).map(canonical));
}
