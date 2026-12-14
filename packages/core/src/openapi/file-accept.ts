import type { FieldDef } from "../model/index.js";
import { isRecord } from "../primitives/value.js";
import {
  isTextualMediaType,
  mediaTypeOf,
  OCTET_STREAM_MEDIA_TYPE,
} from "../internal/media-type.js";

const FILE_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["file", "image"]);

export function fileAccept(type: FieldDef["type"], declared: unknown): string[] | undefined {
  if (!FILE_TYPES.has(type) || typeof declared !== "string") return undefined;
  const accept = declared
    .split(",")
    .map((entry) => mediaTypeOf(entry))
    .filter(
      (entry) => entry !== "" && entry !== OCTET_STREAM_MEDIA_TYPE && !isTextualMediaType(entry),
    );
  return accept.length === 0 ? undefined : accept;
}

export function withEncoding(fields: FieldDef[], encoding: unknown): FieldDef[] {
  if (!isRecord(encoding)) return fields;
  return fields.map((field) => {
    const entry = encoding[field.name];
    const accept = fileAccept(field.type, isRecord(entry) ? entry["contentType"] : undefined);
    return accept === undefined ? field : { ...field, file: { ...field.file, accept } };
  });
}
