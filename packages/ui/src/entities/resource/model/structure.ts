import { isEmptyValue, isRecord } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { displayPhone } from "@/shared/lib";
import type { PhoneCountry } from "@/shared/lib";
import type { Labels } from "@/shared/i18n";
import { isPhone, isPhoneList } from "./presentation";

export type ListShape = "list" | "items" | "chips";

export type PartKind =
  "phone" | "link" | "email" | "text" | "enum" | "number" | "date" | "datetime";

export interface ItemPart {
  readonly kind: PartKind;
  readonly field: FieldDef;
  readonly value: unknown;
}

export interface ItemSummary {
  readonly lead: ItemPart;
  readonly mark?: ItemPart;
  readonly note?: ItemPart;
  readonly rest: readonly ItemPart[];
}

const TABULAR: ReadonlySet<FieldDef["type"]> = new Set(["number", "integer", "money", "relation"]);
const LEADS: readonly PartKind[] = ["phone", "link", "email", "text"];
const ID_NAME = /^(id|.*_id)$/;
const HANDLE_SEGMENTS = 1;

function partKind(field: FieldDef): PartKind {
  if (isPhone(field)) return "phone";
  switch (field.type) {
    case "url":
      return "link";
    case "email":
      return "email";
    case "enum":
    case "boolean":
      return "enum";
    case "number":
    case "integer":
    case "money":
      return "number";
    case "date":
      return "date";
    case "datetime":
      return "datetime";
    default:
      return "text";
  }
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

function valueKind(field: FieldDef, value: unknown): PartKind {
  const kind = partKind(field);
  return kind === "text" && typeof value === "string" && CALENDAR_DATE.test(value) ? "date" : kind;
}

const TITLE_NAMES = /^(name|title|label)$/;
const CHIP_PARTS: ReadonlySet<FieldDef["type"]> = new Set(["string", "enum"]);
const MAX_CHIP_PARTS = 3;

function isReference(parts: readonly FieldDef[]): boolean {
  return (
    parts.some((part) => part.name === "id") &&
    parts.some((part) => TITLE_NAMES.test(part.name)) &&
    parts.length <= MAX_CHIP_PARTS &&
    parts.every((part) => part.name === "id" || CHIP_PARTS.has(part.type))
  );
}

export function listShape(field: FieldDef): ListShape {
  const parts = field.items?.fields ?? [];
  if (isReference(parts)) return "chips";
  const tabular = parts.some((part) => TABULAR.has(part.type) && !ID_NAME.test(part.name));
  return tabular ? "items" : "list";
}

const CONTACT_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["email", "url"]);

export function isContactList(field: FieldDef): boolean {
  const items = field.items;
  if (field.type !== "list" || items === undefined || listShape(field) === "items") return false;
  return (
    isPhoneList(field) ||
    CONTACT_TYPES.has(items.type) ||
    (items.fields ?? []).some((part) => CONTACT_TYPES.has(part.type))
  );
}

export function listItems(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value.filter((item: unknown) => !isEmptyValue(item)) : [];
}

function shownValue(value: unknown): unknown {
  if (Array.isArray(value)) return undefined;
  if (!isRecord(value)) return value;
  const named = Object.entries(value).find(([key]) => TITLE_NAMES.test(key))?.[1];
  return typeof named === "string" ? named : undefined;
}

export function itemSummary(field: FieldDef, item: unknown): ItemSummary | undefined {
  const items = field.items;
  if (items === undefined) return undefined;
  if (!isRecord(item)) {
    return !isEmptyValue(item)
      ? {
          lead: {
            kind: isPhoneList(field) ? "phone" : valueKind(items, item),
            field: items,
            value: item,
          },
          rest: [],
        }
      : undefined;
  }
  const parts = (items.fields ?? []).flatMap((part) => {
    const value = shownValue(item[part.name]);
    return ID_NAME.test(part.name) || isEmptyValue(value)
      ? []
      : [{ kind: valueKind(part, value), field: part, value }];
  });
  const lead =
    LEADS.map((kind) => parts.find((part) => part.kind === kind)).find(
      (part) => part !== undefined,
    ) ?? parts[0];
  if (lead === undefined) return undefined;
  const choice = parts.find((part) => part !== lead && part.kind === "enum");
  const linked = lead.kind === "link";
  return {
    lead,
    ...(choice === undefined ? {} : linked ? { mark: choice } : { note: choice }),
    rest: parts.filter((part) => part !== lead && part !== choice),
  };
}

export function linkHandle(url: string): string {
  if (!URL.canParse(url)) return url;
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^www\./, "");
  const segments = parsed.pathname.split("/").filter((segment) => segment !== "");
  if (segments.length === 0) return host;
  return segments.length === HANDLE_SEGMENTS
    ? `@${(segments[0] ?? "").replace(/^@/, "")}`
    : segments.join("/");
}

export function linkLabel(url: string): string {
  if (!URL.canParse(url)) return url;
  const parsed = new URL(url);
  const path = parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/$/, "");
  return `${parsed.hostname.replace(/^www\./, "")}${path}`;
}

export function itemText(summary: ItemSummary, home: PhoneCountry): string {
  const { lead, mark } = summary;
  const value = String(lead.value);
  if (lead.kind === "phone") return displayPhone(value, home).text;
  if (lead.kind === "link") return mark === undefined ? linkLabel(value) : linkHandle(value);
  return value;
}

const JOINED = " · ";

export function joinedText(
  def: ResourceDef,
  field: FieldDef,
  value: unknown,
  label: Labels,
): string | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = field.items;
  const texts = value.flatMap((item: unknown) => {
    if (typeof item !== "string" && typeof item !== "number" && typeof item !== "boolean")
      return [];
    return [
      items !== undefined && (items.type === "enum" || items.enumLabels !== undefined)
        ? label.enumValue(def, items, item)
        : String(item),
    ];
  });
  return texts.length === 0 ? undefined : texts.join(JOINED);
}
