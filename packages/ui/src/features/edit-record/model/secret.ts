import { isRecord } from "@admigo/core/primitives";
import type { ResourceDef } from "@admigo/core";

export interface RevealedSecret {
  readonly name: string;
  readonly value: string;
}

export interface CreatedRecord {
  readonly record: unknown;
  readonly secret?: RevealedSecret;
}

const SECRET_NAMES =
  /^(token|secret|api_?token|plain_?text_?token|access_?token|client_?secret|password|key)$/i;

export function revealSecret(def: ResourceDef, created: unknown): CreatedRecord {
  if (!isRecord(created)) return { record: created };
  const known = new Set(def.fields.map((field) => field.name));
  const found = Object.entries(created).find(
    ([name, value]) => !known.has(name) && SECRET_NAMES.test(name) && typeof value === "string",
  );
  if (found === undefined) return { record: created };
  const [name, value] = found;
  const rest = Object.fromEntries(Object.entries(created).filter(([key]) => key !== name));
  const nested = Object.values(rest).find(
    (candidate) => isRecord(candidate) && Object.hasOwn(candidate, def.idField),
  );
  return { record: nested ?? rest, secret: { name, value: String(value) } };
}
