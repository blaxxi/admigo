import type { FieldDef } from "@admigo/core";
import { listText } from "@/shared/lib";
import { colorField, isPhone } from "@/entities/resource";

export type SectionId = "identity" | "contact" | "relations" | "lifecycle" | "amounts" | "entries";

export type SectionTitle =
  | "identity"
  | "contact"
  | "relations"
  | "status"
  | "dates"
  | "statusAndDates"
  | "amounts"
  | "numbers"
  | "entries";

export type FieldSize = "entries" | "full" | "wide" | "medium" | "short";

export interface FormSection {
  readonly id: string;
  readonly title: SectionTitle;
  readonly label?: string;
  readonly description?: string;
  readonly untitled?: boolean;
  readonly fields: readonly FieldDef[];
  readonly rows: readonly (readonly FieldDef[])[];
}

export interface DeclaredSection {
  readonly title?: string;
  readonly description?: string;
  readonly fields: readonly (string | readonly string[])[];
}

function names(entry: string | readonly string[]): readonly string[] {
  return typeof entry === "string" ? [entry] : entry;
}

const ORDER: readonly SectionId[] = [
  "identity",
  "contact",
  "relations",
  "lifecycle",
  "amounts",
  "entries",
];
const CONTACT_NAMES = /(^|_)(phone|mobile|tel|telephone|fax|website)$/i;

const CONTACT_PARTS: ReadonlySet<FieldDef["type"]> = new Set(["email", "url"]);

function contactItems(field: FieldDef): boolean {
  return (field.items?.fields ?? []).some(
    (part) => CONTACT_PARTS.has(part.type) || CONTACT_NAMES.test(part.name) || isPhone(part),
  );
}

function sectionOf(field: FieldDef): SectionId {
  if (colorField(field) !== undefined) return "identity";
  if (field.type === "object" && field.fields !== undefined) return "entries";
  if (field.type === "list") {
    if (contactItems(field)) return "contact";
    return (field.items?.fields ?? []).length > 1 ? "entries" : "identity";
  }
  switch (field.type) {
    case "email":
    case "url":
      return "contact";
    case "relation":
      return "relations";
    case "enum":
    case "boolean":
    case "date":
    case "datetime":
      return "lifecycle";
    case "money":
    case "number":
    case "integer":
      return "amounts";
    default:
      return CONTACT_NAMES.test(field.name) ? "contact" : "identity";
  }
}

export function formSections(
  fields: readonly FieldDef[],
  title: string | undefined,
  declared: readonly DeclaredSection[] = [],
): readonly FormSection[] {
  const claimed = new Set(declared.flatMap((section) => section.fields.flatMap(names)));
  const grouped = new Map<SectionId, FieldDef[]>();
  for (const field of fields) {
    if (claimed.has(field.name)) continue;
    const id = field.name === title ? "identity" : sectionOf(field);
    grouped.set(id, [...(grouped.get(id) ?? []), field]);
  }
  const automatic = ORDER.flatMap((id) => {
    const members = grouped.get(id) ?? [];
    return members.length === 0
      ? []
      : [
          {
            id,
            title: titleOf(id, members),
            fields: members,
            rows: members.map((field) => [field]),
          },
        ];
  });
  const own = declared.flatMap((section, index): FormSection[] => {
    const rows = section.fields.flatMap((entry) => {
      const row = names(entry).flatMap((name) => fields.find((field) => field.name === name) ?? []);
      return row.length === 0 ? [] : [row];
    });
    return rows.length === 0
      ? []
      : [
          {
            id: `declared-${String(index)}`,
            title: "identity",
            ...(section.title === undefined ? { untitled: true } : { label: section.title }),
            ...(section.description === undefined ? {} : { description: section.description }),
            fields: rows.flat(),
            rows,
          },
        ];
  });
  return [...automatic, ...own];
}

const DATED: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);

function titleOf(id: SectionId, fields: readonly FieldDef[]): SectionTitle {
  if (id === "lifecycle") {
    const dates = fields.filter((field) => DATED.has(field.type)).length;
    if (dates === 0) return "status";
    return dates === fields.length ? "dates" : "statusAndDates";
  }
  if (id === "amounts") {
    return fields.some((field) => field.type === "money") ? "amounts" : "numbers";
  }
  return id;
}

const LISTED = 4;
const SHOWN_BEFORE_MORE = 3;

function lowered(label: string): string {
  const second = label[1];
  return second !== undefined && second === second.toLowerCase() && second !== second.toUpperCase()
    ? `${label[0]?.toLowerCase() ?? ""}${label.slice(1)}`
    : label;
}

function listed(
  labels: readonly string[],
  locale: string,
  more: (count: number) => string,
): string {
  const items =
    labels.length > LISTED
      ? [...labels.slice(0, SHOWN_BEFORE_MORE), more(labels.length - SHOWN_BEFORE_MORE)]
      : [...labels];
  const words = items.map((item, index) => (index === 0 ? item : lowered(item)));
  return listText(locale, words, { type: "conjunction" });
}

const NAMED_UP_TO = 3;

function distinct(labels: readonly string[]): string[] {
  const lowered = new Set(labels.map((label) => label.toLocaleLowerCase()));
  return labels.filter((label) => !lowered.has(`${label.toLocaleLowerCase()}s`));
}

export function sectionTitle(
  section: FormSection,
  all: readonly string[],
  locale: string,
  noun: (title: SectionTitle) => string,
  more: (count: number) => string,
): string {
  if (section.label !== undefined) return section.label;
  const labels = distinct(all);
  return labels.length <= NAMED_UP_TO ? listed(labels, locale, more) : noun(section.title);
}

const LONG_TEXT_LENGTH = 200;
const LINE_LENGTH = 255;
const LONG_NAMES =
  /(^|_)(description|desc|body|content|notes?|comments?|summary|bio|about|message|details|instructions|text|markdown|html|excerpt|abstract)$/i;
const CODE_NAMES =
  /(^|_)(code|sku|slug|key|hex|colou?r|hue|zip|postcode|postal_code|iso|currency|locale|lang|initials|abbr)$/i;

export function isMultiline(field: FieldDef): boolean {
  if (field.format === "line") return false;
  if (field.format === "multiline") return true;
  const limit = field.constraints?.maxLength;
  if (limit !== undefined)
    return limit > LINE_LENGTH || (limit > LONG_TEXT_LENGTH && LONG_NAMES.test(field.name));
  if (field.format === "markdown" || field.format === "html") return true;
  return field.type === "text" && LONG_NAMES.test(field.name);
}

const FREE_TEXT: ReadonlySet<FieldDef["type"]> = new Set(["string", "text", "email", "url"]);

export function isCodeField(field: FieldDef): boolean {
  return CODE_NAMES.test(field.name);
}

export function fieldSize(field: FieldDef): FieldSize {
  if (colorField(field) !== undefined) return "short";
  if (field.type === "enum" && isCodeField(field)) return "short";
  if (field.type === "list" && (field.items?.fields ?? []).some((part) => FREE_TEXT.has(part.type)))
    return "entries";
  if (field.type === "object" && field.fields !== undefined) return "entries";
  switch (field.type) {
    case "number":
    case "integer":
    case "money":
    case "date":
      return "short";
    case "datetime":
    case "email":
    case "url":
      return "medium";
    case "string":
    case "text":
      if (isMultiline(field)) return "full";
      if (isPhone(field)) return "medium";
      return isCodeField(field) ? "short" : "wide";
    default:
      return "wide";
  }
}

export function isOptional(field: FieldDef): boolean {
  if (field.type === "list") return (field.constraints?.minItems ?? 0) === 0;
  return !field.required || field.nullable;
}

export function marksOptional(field: FieldDef): boolean {
  return isOptional(field) && (field.nullable || field.default === undefined);
}

export function quickFields(
  fields: readonly FieldDef[],
  title: string | undefined,
): readonly FieldDef[] {
  return fields.filter((field) => field.name === title || !isOptional(field));
}
