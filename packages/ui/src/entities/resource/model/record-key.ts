import { compositeKeyParts } from "@admigo/core/primitives";
import type { FieldDef, Id, ResourceDef } from "@admigo/core";

const SEPARATOR = "~";
const ESCAPED = /%(25|7E)/gi;
const NUMERIC: ReadonlySet<FieldDef["type"]> = new Set(["integer", "number"]);
const NUMBER = /^-?\d+(\.\d+)?$/;

const PATH_PARAM = /\{[^/{}]+\}/g;

function pathParams(def: ResourceDef): number {
  return def.path.match(PATH_PARAM)?.length ?? 0;
}

function keyFields(def: ResourceDef): readonly string[] | undefined {
  if (def.key !== undefined && def.key.length > 1) return def.key;
  const params = pathParams(def);
  return params === 0 ? undefined : [...Array.from({ length: params }, () => ""), def.idField];
}

export function nestedRecordId(def: ResourceDef, own: Id, parentId: string): Id {
  const params = pathParams(def);
  if (params === 0 || compositeKeyParts(String(own))?.length === params + 1) return own;
  const parts = [...(compositeKeyParts(parentId) ?? [parentId]), own];
  return parts.length === params + 1 ? JSON.stringify(parts) : own;
}

function escape(part: Id): string {
  return String(part).replaceAll("%", "%25").replaceAll(SEPARATOR, "%7E");
}

function unescape(part: string): string {
  return part.replace(ESCAPED, (code: string) => (code.toUpperCase() === "%25" ? "%" : SEPARATOR));
}

export function idSegment(def: ResourceDef, id: string): string {
  const key = keyFields(def);
  if (key === undefined) return id;
  const parts = compositeKeyParts(id);
  return parts?.length !== key.length ? id : parts.map(escape).join(SEPARATOR);
}

export function idOfSegment(def: ResourceDef, segment: string): string {
  const key = keyFields(def);
  if (key === undefined || compositeKeyParts(segment)?.length === key.length) return segment;
  const parts = segment.split(SEPARATOR);
  if (parts.length !== key.length) return segment;
  return JSON.stringify(
    parts.map((part, index) => {
      const text = unescape(part);
      const field = def.fields.find((candidate) => candidate.name === key[index]);
      return field !== undefined && NUMERIC.has(field.type) && NUMBER.test(text)
        ? Number(text)
        : text;
    }),
  );
}
