import { isEnumValue } from "../model/index.js";
import { sentenceCase } from "../primitives/name.js";
import { resolveSchema } from "./refs.js";
import type { Schema } from "./refs.js";

const ALIGNED_LABEL_KEYS = ["x-enumNames", "x-enum-varnames", "x-enum-descriptions"] as const;
const VARNAMES_KEY = "x-enum-varnames";
const DESCRIPTIONS_KEY = "x-enum-descriptions";
const NAMED_KEYS = ["x-enumNames", VARNAMES_KEY] as const;

type LabelEntry = readonly [string, string];

function alignedLabels(schema: Schema, key: string): LabelEntry[] {
  const values = schema["enum"];
  const names = schema[key];
  if (!Array.isArray(values) || !Array.isArray(names) || names.length !== values.length) return [];
  return values.flatMap((value: unknown, index): LabelEntry[] => {
    const name: unknown = names[index];
    if (!isEnumValue(value) || typeof name !== "string" || name === "") return [];
    return [[String(value), key === VARNAMES_KEY ? sentenceCase(name) : name]];
  });
}

function oneOfTexts(spec: unknown, schema: Schema, key: "title" | "description"): LabelEntry[] {
  const members = schema["oneOf"];
  if (!Array.isArray(members)) return [];
  return members.flatMap((member: unknown): LabelEntry[] => {
    const resolved = resolveSchema(spec, member);
    if (resolved === undefined) return [];
    const value: unknown = resolved["const"];
    const text: unknown = resolved[key];
    return isEnumValue(value) && typeof text === "string" && text !== ""
      ? [[String(value), text]]
      : [];
  });
}

function entriesOf(entries: readonly LabelEntry[]): Readonly<Record<string, string>> | undefined {
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

export function readEnumDescriptions(
  spec: unknown,
  schema: Schema,
): Readonly<Record<string, string>> | undefined {
  const named = NAMED_KEYS.some((key) => alignedLabels(schema, key).length > 0);
  const aligned = named ? alignedLabels(schema, DESCRIPTIONS_KEY) : [];
  return entriesOf(aligned.length > 0 ? aligned : oneOfTexts(spec, schema, "description"));
}

export function readEnumLabels(
  spec: unknown,
  schema: Schema,
): Readonly<Record<string, string>> | undefined {
  const sources = [
    ...ALIGNED_LABEL_KEYS.map((key) => alignedLabels(schema, key)),
    oneOfTexts(spec, schema, "title"),
  ];
  const labels = sources.find((entries) => entries.length > 0);
  return labels === undefined ? undefined : Object.fromEntries(labels);
}
