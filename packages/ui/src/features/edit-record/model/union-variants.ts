import type { FieldDef } from "@admigo/core";
import { get } from "es-toolkit/compat";
import { rowsAt } from "@/entities/resource";

type Row = Readonly<Record<string, unknown>>;
type Union = NonNullable<FieldDef["union"]>;
type Variant = Union["variants"][number];

const TYPES: readonly FieldDef["type"][] = [
  "string",
  "text",
  "number",
  "integer",
  "boolean",
  "date",
  "datetime",
  "email",
  "url",
  "enum",
  "money",
];
const ALIASES: Readonly<Record<string, FieldDef["type"]>> = {
  float: "number",
  decimal: "number",
  int: "integer",
  bool: "boolean",
  select: "enum",
  textarea: "text",
};

function words(name: string): string {
  const spaced = name.replaceAll(/[_-]+/gu, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function typeOf(value: unknown): FieldDef["type"] {
  if (typeof value !== "string") return "string";
  const alias = ALIASES[value];
  return alias ?? TYPES.find((type) => type === value) ?? "string";
}

function choices(row: Row): FieldDef["enumValues"] {
  const listed: unknown = row["enum"] ?? row["options"] ?? row["values"];
  if (!Array.isArray(listed)) return undefined;
  const values = listed.flatMap((item: unknown) => {
    if (typeof item === "string" || typeof item === "number") return [item];
    if (typeof item === "object" && item !== null) {
      const value: unknown = Reflect.get(item, "value");
      return typeof value === "string" || typeof value === "number" ? [value] : [];
    }
    return [];
  });
  return values.length === 0 ? undefined : values;
}

export function variantField(row: Row): FieldDef | undefined {
  const name = row["name"] ?? row["key"];
  if (typeof name !== "string" || name === "") return undefined;
  const values = choices(row);
  const label = row["label"] ?? row["title"];
  const required = row["required"] === true;
  return {
    name,
    label: typeof label === "string" ? label : words(name),
    type: values === undefined ? typeOf(row["type"]) : "enum",
    nullable: !required,
    readOnly: false,
    required,
    ...(values === undefined ? {} : { enumValues: values }),
  };
}

export function loadedVariants(union: Union, body: unknown): readonly Variant[] {
  const from = union.variantsFrom;
  if (from === undefined) return union.variants;
  return rowsAt(body, from.path).flatMap((row) => {
    const value: unknown = get(row, from.value ?? "name");
    if (typeof value !== "string" && typeof value !== "number") return [];
    const label: unknown = get(row, from.label ?? "label");
    const fields: unknown = get(row, from.fields ?? "fields");
    return [
      {
        value: String(value),
        label: typeof label === "string" ? label : words(String(value)),
        fields: (Array.isArray(fields) ? fields : []).flatMap((entry: unknown) => {
          if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return [];
          const field = variantField({ ...entry });
          return field === undefined ? [] : [field];
        }),
      },
    ];
  });
}
