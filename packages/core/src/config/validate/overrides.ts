import { closest } from "fastest-levenshtein";
import type { FieldDef } from "../../model/index.js";

const PATH_SEPARATOR = ".";
const ITEMS = "[]";

export function suggestion(name: string, candidates: readonly string[]): string {
  if (candidates.length === 0) return "";
  return `; did you mean "${closest(name, [...candidates])}"?`;
}

function childrenOf(field: FieldDef | undefined): readonly FieldDef[] {
  return field?.fields ?? field?.items?.fields ?? [];
}

export function pathCandidates(fields: readonly FieldDef[], prefix = ""): string[] {
  return fields.flatMap((field) => {
    const name = `${prefix}${field.name}`;
    return [name, ...pathCandidates(childrenOf(field), `${name}${PATH_SEPARATOR}`)];
  });
}

export function hasPath(fields: readonly FieldDef[], path: readonly string[]): boolean {
  const [part, ...rest] = path;
  const head = part?.endsWith(ITEMS) === true ? part.slice(0, -ITEMS.length) : part;
  const field = fields.find((candidate) => candidate.name === head);
  if (field === undefined) return false;
  return rest.length === 0 || hasPath(childrenOf(field), rest);
}
