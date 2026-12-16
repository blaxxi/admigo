import type { FieldDef, FieldType } from "../model/index.js";
import { labelFromName, nameWords, splitWords } from "../primitives/name.js";
import { imageWord } from "../primitives/vocabulary.js";

const PLAIN_IMAGE_WORDS = new Set([
  "image",
  "thumbnail",
  "thumb",
  "photo",
  "picture",
  "avatar",
  "logo",
]);
const ADDRESS_WORDS = new Set(["url", "uri", "src", "href", "path"]);
const ADDRESS_FORMATS = new Set(["uri", "url", "binary", "byte"]);
const TEXT_FORMATS = new Set(["text", "varchar", "character varying"]);
const IMAGE_TYPES: ReadonlySet<FieldType> = new Set(["string", "text", "url"]);
const DATE_TIME_LEADS = new Set(["scheduled", "starts", "ends", "start", "end"]);
const DATE_TIME_TAILS = new Set(["at"]);
const DATE_TAILS = new Set(["on", "date"]);
const LEAD_TAILS = new Set(["for", "at", "time"]);
const EMAIL_WORD = "email";
const NUMBER_TYPES: ReadonlySet<FieldType> = new Set(["number", "integer"]);
const CURRENCY_WORDS = new Set([
  "aud",
  "brl",
  "cad",
  "chf",
  "cny",
  "eur",
  "gbp",
  "inr",
  "jpy",
  "mxn",
  "pln",
  "sek",
  "usd",
]);
const DURATION_UNITS = new Map([
  ["ms", "ms"],
  ["millis", "ms"],
  ["milliseconds", "ms"],
  ["sec", "s"],
  ["secs", "s"],
  ["seconds", "s"],
  ["mins", "min"],
  ["minutes", "min"],
  ["hrs", "h"],
  ["hours", "h"],
]);
const AMOUNT_WORDS = new Set([
  "price",
  "amount",
  "total",
  "subtotal",
  "revenue",
  "cost",
  "fee",
  "balance",
  "refunded",
  "paid",
  "tax",
  "discount",
  "spend",
  "spent",
  "earnings",
  "payout",
  "salary",
  "budget",
]);
const INSTANT_WORDS = new Set(["at", "on", "epoch", "timestamp", "since", "until"]);
const PERCENT_WORDS = new Set(["pct", "percent", "percentage"]);
const SHARE_WORDS = new Set(["share", "proportion", "fraction"]);
const WHOLE = 1;
const HUNDRED = 100;
const BYTE_WORDS = new Set(["bytes"]);
const NOT_A_WORD = /[^a-z\d]/g;

type UnitMeaning = Pick<FieldDef, "type" | "format" | "unit" | "money">;

function singular(word: string): string {
  return word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
}

function isImage(field: FieldDef, parts: readonly string[]): boolean {
  if (!IMAGE_TYPES.has(field.type)) return false;
  const format = field.format;
  if (format !== undefined && !ADDRESS_FORMATS.has(format) && !TEXT_FORMATS.has(format))
    return false;
  const named = parts.map(singular);
  const last = named.at(-1) ?? "";
  const pictured = imageWord(last) !== undefined;
  if (named.length === 1) return PLAIN_IMAGE_WORDS.has(last) || (field.type === "url" && pictured);
  const imaged = parts.slice(0, -1).some((word) => imageWord(word) !== undefined);
  if (ADDRESS_WORDS.has(last)) return imaged;
  if (!pictured) return false;
  return (
    field.type === "url" ||
    (format !== undefined && ADDRESS_FORMATS.has(format)) ||
    PLAIN_IMAGE_WORDS.has(last)
  );
}

function dateType(field: FieldDef, parts: readonly string[]): FieldType | undefined {
  if (field.type !== "string" || field.format !== undefined) return undefined;
  const first = parts[0] ?? "";
  const last = parts.at(-1) ?? "";
  if (parts.length > 1 && DATE_TAILS.has(last)) return "date";
  if (parts.length > 1 && DATE_TIME_TAILS.has(last)) return "datetime";
  if (
    DATE_TIME_LEADS.has(first) &&
    (parts.length === 1 || (parts.length === 2 && LEAD_TAILS.has(last)))
  )
    return "datetime";
  return undefined;
}

function emailType(field: FieldDef, parts: readonly string[]): FieldType | undefined {
  return field.type === "string" && field.format === undefined && parts.at(-1) === EMAIL_WORD
    ? "email"
    : undefined;
}

function amountMoney(field: FieldDef, parts: readonly string[]): Partial<FieldDef> {
  return field.type === "number" &&
    field.format === undefined &&
    field.unit === undefined &&
    AMOUNT_WORDS.has(parts.at(-1) ?? "")
    ? { type: "money", money: { scale: "decimal" } }
    : {};
}

function refinedType(field: FieldDef): FieldType {
  const parts = nameWords(field.name);
  if (isImage(field, parts)) return "image";
  return dateType(field, parts) ?? emailType(field, parts) ?? field.type;
}

function unitMeaning(field: FieldDef, parts: readonly string[]): UnitMeaning | undefined {
  const last = parts.at(-1) ?? "";
  if (CURRENCY_WORDS.has(last) && (NUMBER_TYPES.has(field.type) || field.type === "money")) {
    const currency = last.toUpperCase();
    return {
      type: "money",
      money: { scale: "decimal", ...field.money, currency: field.money?.currency ?? currency },
    };
  }
  if (!NUMBER_TYPES.has(field.type) || field.format !== undefined || field.unit !== undefined) {
    return undefined;
  }
  const duration = DURATION_UNITS.get(last);
  if (duration !== undefined && !INSTANT_WORDS.has(parts.at(-2) ?? "")) {
    return { type: field.type, format: "duration", unit: duration };
  }
  if (PERCENT_WORDS.has(last)) return { type: field.type, unit: "%" };
  if (SHARE_WORDS.has(last)) return shareMeaning(field);
  if (BYTE_WORDS.has(last)) return { type: field.type, format: "bytes" };
  return undefined;
}

function shareMeaning(field: FieldDef): UnitMeaning | undefined {
  const most = field.constraints?.maximum;
  if (most !== undefined && most <= WHOLE) return { type: field.type, format: "percent" };
  if ((most !== undefined && most <= HUNDRED) || field.type === "integer")
    return { type: field.type, unit: "%" };
  return undefined;
}

function squashed(text: string): string {
  return text.toLowerCase().replaceAll(NOT_A_WORD, "");
}

function refinedLabel(field: FieldDef, unit: UnitMeaning | undefined): string {
  if (squashed(field.label) !== squashed(field.name)) return field.label;
  const words = splitWords(field.name);
  const spoken = SHARE_WORDS.has((words.at(-1) ?? "").toLowerCase());
  const named = unit !== undefined && !spoken && words.length > 1 ? words.slice(0, -1) : words;
  return labelFromName(named.join("_"));
}

function isImageAddress(part: FieldDef): boolean {
  const [word, ...rest] = nameWords(part.name);
  return IMAGE_TYPES.has(part.type) && rest.length === 0 && ADDRESS_WORDS.has(word ?? "");
}

function pictureParts(owner: FieldDef, holder: FieldDef): FieldDef {
  const pictured = imageWord(nameWords(owner.name).at(-1) ?? "") !== undefined;
  if (!pictured || holder.type !== "object" || holder.fields === undefined) return holder;
  return {
    ...holder,
    fields: holder.fields.map((part) => (isImageAddress(part) ? { ...part, type: "image" } : part)),
  };
}

export function refineField(field: FieldDef): FieldDef {
  const parts = nameWords(field.name);
  const unit = unitMeaning(field, parts);
  const amount = unit === undefined ? amountMoney(field, parts) : {};
  const type = unit?.type ?? amount.type ?? refinedType(field);
  const label = refinedLabel(field, unit);
  const own = pictureParts(field, field);
  return {
    ...field,
    ...unit,
    ...amount,
    ...(type !== field.type && { type }),
    ...(label !== field.label && { label }),
    ...(own.fields !== undefined && { fields: own.fields.map(refineField) }),
    ...(field.items !== undefined && { items: refineField(pictureParts(field, field.items)) }),
  };
}
