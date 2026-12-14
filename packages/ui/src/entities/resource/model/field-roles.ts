import { imageWord, isCodeWord, nameWords } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { webHref } from "@/shared/lib";

export type ImageFit = "contain" | "cover";

export type NumberRole = "year" | "identifier";

const YEAR_WORDS = new Set(["year", "yr"]);
const CONTACT_WORDS = new Set([
  "zip",
  "zipcode",
  "postal",
  "postcode",
  "phone",
  "tel",
  "telephone",
  "mobile",
  "pin",
]);
const QUANTITY_WORDS = new Set(["count", "total", "sum", "active"]);
const YEAR_LOW = 1000;
const YEAR_HIGH = 2999;
const INTEGERS: ReadonlySet<FieldDef["type"]> = new Set(["integer", "number"]);
const IMAGE_RANK = ["avatar", "logo", "thumbnail", "icon", "image", "picture", "photo", "cover"];
const ADDRESS_PATH = /^\/(?!\/)/;
const INLINE_IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);/i;
const TAIL_SEGMENTS = 1;

function yearBounded(field: FieldDef): boolean {
  const { minimum, maximum } = field.constraints ?? {};
  return (
    minimum !== undefined && maximum !== undefined && minimum >= YEAR_LOW && maximum <= YEAR_HIGH
  );
}

export function isIdentifierName(name: string): boolean {
  const words = nameWords(name);
  return (
    isCodeWord(words.at(-1)) ||
    CONTACT_WORDS.has(words.at(-1) ?? "") ||
    (words.length > 1 && words.at(-2) === "postal")
  );
}

export function numberRole(field: FieldDef): NumberRole | undefined {
  if (!INTEGERS.has(field.type)) return undefined;
  if (field.format === "identifier") return "identifier";
  if (field.format === "year") return "year";
  const words = nameWords(field.name);
  const last = words.at(-1) ?? "";
  if (isIdentifierName(field.name)) return "identifier";
  if (field.type !== "integer") return undefined;
  if (
    YEAR_WORDS.has(last) ||
    (YEAR_WORDS.has(words[0] ?? "") && words.length === 2 && !QUANTITY_WORDS.has(last))
  )
    return "year";
  return yearBounded(field) ? "year" : undefined;
}

const COVER_RANK = ["cover", "image", "picture", "photo", "thumbnail", "logo", "icon", "avatar"];

function imageRank(field: FieldDef, order: readonly string[]): number {
  const ranks = nameWords(field.name)
    .map((word) => order.indexOf(imageWord(word) ?? ""))
    .filter((rank) => rank >= 0);
  return ranks.length === 0 ? order.length : Math.min(...ranks);
}

export function coverFields(fields: readonly FieldDef[]): readonly FieldDef[] {
  return rankedImages(fields, COVER_RANK);
}

export function imageFields(fields: readonly FieldDef[]): readonly FieldDef[] {
  return rankedImages(fields, IMAGE_RANK);
}

function rankedImages(fields: readonly FieldDef[], order: readonly string[]): readonly FieldDef[] {
  return fields
    .filter((field) => field.type === "image")
    .map((field, index) => ({ field, index, rank: imageRank(field, order) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .map(({ field }) => field);
}

export function primaryImage(def: ResourceDef): FieldDef | undefined {
  return imageFields(def.fields)[0];
}

export function imageSource(value: unknown): string | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  if (ADDRESS_PATH.test(value) || INLINE_IMAGE.test(value)) return value;
  return webHref(value);
}

export interface RecordPicture {
  readonly field: FieldDef;
  readonly source: string;
}

export function recordPicture(
  fields: readonly FieldDef[],
  record: Readonly<Record<string, unknown>>,
): RecordPicture | undefined {
  for (const field of imageFields(fields)) {
    const source = imageSource(record[field.name]);
    if (source !== undefined) return { field, source };
  }
  for (const field of fields) {
    const nested = record[field.name];
    if (field.fields === undefined || typeof nested !== "object" || nested === null) continue;
    for (const child of imageFields(field.fields)) {
      const source = imageSource(Reflect.get(nested, child.name));
      if (source !== undefined) return { field, source };
    }
  }
  return undefined;
}

export function recordImage(
  fields: readonly FieldDef[],
  record: Readonly<Record<string, unknown>>,
): string | undefined {
  return recordPicture(fields, record)?.source;
}

export function linkText(url: string): string {
  if (!URL.canParse(url)) return url;
  const parsed = new URL(url);
  const host = parsed.hostname.replace(/^www\./, "");
  const segments = parsed.pathname.split("/").filter((segment) => segment !== "");
  if (segments.length === 0) return host;
  const tail = segments.slice(-TAIL_SEGMENTS).join("/");
  return segments.length > TAIL_SEGMENTS ? `${host}/…/${tail}` : `${host}/${tail}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/;

export function isoMoment(value: string): "date" | "datetime" | undefined {
  if (ISO_DATE.test(value)) return Number.isNaN(Date.parse(value)) ? undefined : "date";
  if (!ISO_DATE_TIME.test(value)) return undefined;
  return Number.isNaN(Date.parse(value.replace(/(\.\d{3})\d+/, "$1"))) ? undefined : "datetime";
}

const ADDRESSES: ReadonlySet<FieldDef["type"]> = new Set(["image", "url", "file"]);
const KEY_WORDS: ReadonlySet<string> = new Set([
  "slug",
  "uuid",
  "guid",
  "handle",
  "key",
  "token",
  "url",
  "uri",
  "href",
]);
const FACT_TYPES: readonly (readonly FieldDef["type"][])[] = [
  ["enum"],
  ["money"],
  ["integer", "number"],
  ["date", "datetime"],
];

export function isKeyLike(field: FieldDef): boolean {
  return (
    ADDRESSES.has(field.type) ||
    numberRole(field) === "identifier" ||
    nameWords(field.name).some((word) => KEY_WORDS.has(word))
  );
}

export function factPriority(field: FieldDef): number {
  if (numberRole(field) === "year") return 0;
  const rank = FACT_TYPES.findIndex((types) => types.includes(field.type));
  return 1 + (rank === -1 ? FACT_TYPES.length : rank);
}
