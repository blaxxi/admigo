import { nameWords } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { titleField } from "./presentation";

const KEY_NAMES = ["id", "uuid", "slug", "key", "code"];
const WRAPPER_WORDS: ReadonlySet<string> = new Set([
  "summary",
  "ref",
  "reference",
  "info",
  "data",
  "detail",
  "details",
  "record",
  "object",
  "preview",
  "brief",
  "card",
  "embed",
  "embedded",
]);
const NO_WRITES = { list: false, get: false, create: false, update: false, delete: false };

export function embeddedDef(field: FieldDef): ResourceDef | undefined {
  if (field.type !== "object" || field.fields === undefined) return undefined;
  const fields = field.fields;
  const key = KEY_NAMES.find((name) => fields.some((part) => part.name === name));
  if (key === undefined) return undefined;
  const def: ResourceDef = {
    name: field.name,
    label: field.label,
    path: "",
    idField: key,
    fields,
    operations: NO_WRITES,
  };
  return titleField(def) === undefined ? undefined : def;
}

function plurals(word: string): readonly string[] {
  if (word.endsWith("y")) return [word, `${word.slice(0, -1)}ies`, `${word}s`];
  if (/(s|x|ch|sh)$/.test(word)) return [word, `${word}es`];
  return [word, `${word}s`];
}

export function embeddedTarget(field: FieldDef, resources: readonly string[]): string | undefined {
  const words = nameWords(field.name).filter((word) => !WRAPPER_WORDS.has(word));
  if (words.length === 0) return undefined;
  const stems = [words.join("-"), words.join("_"), words.join("")];
  const candidates = stems.flatMap(plurals);
  return candidates.find((candidate) => resources.includes(candidate));
}

export function lineDef(def: ResourceDef, name: string): ResourceDef | undefined {
  const field = def.fields.find((candidate) => candidate.name === name);
  const fields = field?.type === "list" ? field.items?.fields : undefined;
  if (field === undefined || fields === undefined || fields.length === 0) return undefined;
  const key = KEY_NAMES.find((candidate) => fields.some((part) => part.name === candidate));
  return {
    name: `${def.name}.${name}`,
    label: field.label,
    path: "",
    idField: key ?? fields[0]?.name ?? "id",
    fields,
    operations: NO_WRITES,
  };
}
