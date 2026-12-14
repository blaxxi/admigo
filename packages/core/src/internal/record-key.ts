import type { Id } from "../model/index.js";
import { AdminError } from "../errors.js";
import { compositeKeyParts } from "../primitives/id.js";

const DOT_SEGMENTS: ReadonlySet<string> = new Set([".", ".."]);

export function isDotSegment(text: string): boolean {
  return DOT_SEGMENTS.has(text);
}

export function recordKey(id: Id): string {
  const key = String(id);
  if (key === "") throw new AdminError("server", "Record id must not be empty");
  if (isDotSegment(key)) throw new AdminError("server", "Record id must not be a dot segment");
  return key;
}

const PATH_PARAM = /\{[^/{}]+\}/g;

export function nestedMember(path: string, id: Id): string | undefined {
  const params = path.match(PATH_PARAM) ?? [];
  if (params.length === 0) return undefined;
  const parts = compositeKeyParts(id);
  if (parts?.length !== params.length + 1) return undefined;
  let index = 0;
  const filled = path.replace(PATH_PARAM, () =>
    encodeURIComponent(recordKey(parts[index++] ?? "")),
  );
  return `${filled}/${encodeURIComponent(recordKey(parts[params.length] ?? ""))}`;
}
