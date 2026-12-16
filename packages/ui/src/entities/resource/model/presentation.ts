import { compositeKeyParts, isId, isRecord, nameWords } from "@admigo/core/primitives";
import { get } from "es-toolkit/compat";
import { uniq } from "es-toolkit/array";
import type { FieldDef, Id, ResourceDef } from "@admigo/core";
import { colorField, swatchColor } from "./color";
import { filledText, isLocaleName, replacedText } from "@/shared/lib";
import { coverFields, imageFields, imageSource, primaryImage } from "./field-roles";
import type { ImageFit } from "./field-roles";
import { galleryImages, isPhotoList } from "./gallery";
import { sourceLocale, translated } from "./translation";

const TITLE_NAMES = ["name", "title", "label"];
const IDENTITY_NAMES = [
  "reference",
  "code",
  "number",
  "subject",
  "headline",
  "summary",
  "plate",
  "sku",
  "username",
  "handle",
  "display_name",
  "full_name",
];
const PHONE_NAMES = ["phone", "phones", "telephone", "telephones", "mobile", "mobiles", "tel"];
const PHONE_LIST = /^(phone|telephone|mobile|tel)s?(_?numbers?)?$/i;
const PERSON_NAME = "name";
const AVATAR_NAME = /^avatar(_?url)?$/i;
const PORTRAIT_NAME = /^(photo|picture)(_?url)?$/i;
const AVATAR_FLAG = /^(has_?)?(avatar|photo|picture)$/i;
const NAME_WORD = "name";
const EMAIL_WORD = "email";
const ADDRESS_WORD = "address";
const ORGANIZATION_NOUNS: ReadonlySet<string> = new Set([
  "agency",
  "business",
  "company",
  "firm",
  "organisation",
  "organization",
]);
const OWN_EMAIL_LEADS: ReadonlySet<string> = new Set([
  "account",
  "contact",
  "login",
  "main",
  "personal",
  "primary",
  "work",
]);
const DISPLAY_NAMES: readonly (readonly string[])[] = [
  ["name"],
  ["full", "name"],
  ["display", "name"],
];
const GIVEN_NAME = ["first", "name"];
const FAMILY_NAME = ["last", "name"];
const TIME_ZONE_NAME = /(^|_)(time_?zone|tz)$/i;
const WORD_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "text"]);
const TITLE_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "text", "translatable"]);
const NUMERIC_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["number", "integer", "money"]);

type Row = Readonly<Record<string, unknown>>;

function byName(def: ResourceDef, name: string | undefined): FieldDef | undefined {
  return name === undefined ? undefined : def.fields.find((field) => field.name === name);
}

const HEADLINE_WORDS: ReadonlySet<string> = new Set([
  "question",
  "subject",
  "summary",
  "headline",
  "topic",
  "prompt",
  "query",
]);

function isHeadline(field: FieldDef): boolean {
  return (
    field.type === "string" &&
    field.writeOnly !== true &&
    nameWords(field.name).some((word) => HEADLINE_WORDS.has(word))
  );
}

const ENTITY_NOUNS: ReadonlySet<string> = new Set([
  "airport",
  "city",
  "company",
  "country",
  "destination",
  "hotel",
  "location",
  "place",
  "region",
  "venue",
]);
const NAME_PARTS: ReadonlySet<string> = new Set(["first", "last", "middle", "given", "family"]);

function isEntityName(field: FieldDef): boolean {
  const words = nameWords(field.name);
  return (
    TITLE_TYPES.has(field.type) &&
    words.length > 1 &&
    words.at(-1) === NAME_WORD &&
    !NAME_PARTS.has(words[0] ?? "")
  );
}

function isEntityNoun(field: FieldDef): boolean {
  return TITLE_TYPES.has(field.type) && ENTITY_NOUNS.has(nameWords(field.name).join(" "));
}

function fallbackTitleField(def: ResourceDef): FieldDef | undefined {
  if (identityField(def) !== undefined) return undefined;
  return (
    def.fields.find(isHeadline) ?? def.fields.find(isEntityName) ?? def.fields.find(isEntityNoun)
  );
}

export function titleField(def: ResourceDef): FieldDef | undefined {
  return (
    byName(def, def.titleField) ??
    byName(def, def.globalSearch?.title) ??
    def.fields.find((field) => TITLE_TYPES.has(field.type) && TITLE_NAMES.includes(field.name)) ??
    fallbackTitleField(def)
  );
}

export function identityField(def: ResourceDef): FieldDef | undefined {
  for (const name of IDENTITY_NAMES) {
    const field = byName(def, name);
    if (field !== undefined && TITLE_TYPES.has(field.type)) return field;
  }
  return undefined;
}

function isOwnEmailName(name: string): boolean {
  const words = nameWords(name);
  const bare = words.at(-1) === ADDRESS_WORD ? words.slice(0, -1) : words;
  return bare.at(-1) === EMAIL_WORD && bare.slice(0, -1).every((word) => OWN_EMAIL_LEADS.has(word));
}

function isOrganization(def: ResourceDef): boolean {
  const title = titleField(def);
  return title !== undefined && nameWords(title.name).some((word) => ORGANIZATION_NOUNS.has(word));
}

export function ownEmailField(def: ResourceDef): FieldDef | undefined {
  if (isOrganization(def)) return undefined;
  return def.fields.find(
    (field) => field.type === "email" && field.writeOnly !== true && isOwnEmailName(field.name),
  );
}

export function isPerson(def: ResourceDef): boolean {
  const named = def.fields.some((field) => field.name === PERSON_NAME);
  return (
    ownEmailField(def) !== undefined ||
    def.fields.some((field) => field.type === "image" && AVATAR_NAME.test(field.name)) ||
    (named &&
      def.fields.some((field) => field.type === "image" && PORTRAIT_NAME.test(field.name))) ||
    (named && def.fields.some((field) => isPhone(field) || isPhoneList(field))) ||
    (named && def.fields.some((field) => field.type === "boolean" && AVATAR_FLAG.test(field.name)))
  );
}

export function isOwnEmail(def: ResourceDef, field: FieldDef): boolean {
  return isPerson(def) && ownEmailField(def)?.name === field.name;
}

function sameWords(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((word, index) => word === right[index]);
}

function wordField(def: ResourceDef, words: readonly string[]): FieldDef | undefined {
  return def.fields.find(
    (field) => WORD_TYPES.has(field.type) && sameWords(nameWords(field.name), words),
  );
}

function filledOf(def: ResourceDef, record: Row, words: readonly string[]): string | undefined {
  const field = wordField(def, words);
  return field === undefined ? undefined : filledText(record[field.name])?.trim() || undefined;
}

export function displayName(def: ResourceDef, record: Row): string | undefined {
  for (const words of DISPLAY_NAMES) {
    const name = filledOf(def, record, words);
    if (name !== undefined) return name;
  }
  const parts = [filledOf(def, record, GIVEN_NAME), filledOf(def, record, FAMILY_NAME)];
  const joined = parts.filter((part) => part !== undefined).join(" ");
  return joined === "" ? undefined : joined;
}

function isNamedThing(def: ResourceDef): boolean {
  const title = titleField(def);
  return (
    title !== undefined &&
    nameWords(title.name).at(-1) === NAME_WORD &&
    !def.fields.some((field) => relationResource(field) === def.name)
  );
}

function markOf(def: ResourceDef, person: boolean, pictured: boolean, color?: string): FaceMark {
  if (person || pictured) return "avatar";
  return color === undefined && isNamedThing(def) ? "monogram" : "dot";
}

const E164_PATTERN = /^\^\\\+/;

export function isPhone(field: FieldDef): boolean {
  return (
    field.type === "string" &&
    (PHONE_NAMES.includes(field.name) || E164_PATTERN.test(field.constraints?.pattern ?? ""))
  );
}

export type Vocabulary = "timeZone" | "locale";

export function vocabularyOf(field: FieldDef): Vocabulary | undefined {
  if (!WORD_TYPES.has(field.type) || field.enumValues !== undefined) return undefined;
  if (TIME_ZONE_NAME.test(field.name)) return "timeZone";
  if (isLocaleName(field.name)) return "locale";
  return undefined;
}

export function isPhoneList(field: FieldDef): boolean {
  return field.type === "list" && field.items?.type === "string" && PHONE_LIST.test(field.name);
}

export function isNumeric(field: FieldDef): boolean {
  return NUMERIC_TYPES.has(field.type);
}

export function recordId(def: ResourceDef, record: Row): Id | undefined {
  const value = record[def.idField];
  if (isId(value)) return value;
  if (def.key === undefined || def.key.includes(def.idField)) return undefined;
  const key = JSON.stringify(def.key.map((path): unknown => get(record, path)));
  return compositeKeyParts(key) === undefined ? undefined : key;
}

export function rowKey(def: ResourceDef, record: Row): string {
  return String(recordId(def, record));
}

export interface RecordFace {
  readonly id: Id | undefined;
  readonly title: string | undefined;
  readonly email: string | undefined;
  readonly image: string | undefined;
  readonly imageField?: string;
  readonly fit?: ImageFit;
  readonly pictured: boolean;
  readonly hueKey: string;
  readonly color: string | undefined;
  readonly shape: "person" | "thing";
  readonly name?: string;
  readonly mark: FaceMark;
}

export type FaceMark = "avatar" | "monogram" | "dot";

export function recordColor(def: ResourceDef, record: Row): string | undefined {
  for (const field of def.fields) {
    const value = record[field.name];
    if (colorField(field, undefined, value) === undefined) continue;
    const color = swatchColor(value);
    if (color !== undefined) return color;
  }
  return undefined;
}

export function fieldText(field: FieldDef, value: unknown, locale?: string): string | undefined {
  const label = field.enumLabels?.[String(value)];
  if (label !== undefined && label !== "") return label;
  if (field.type !== "translatable") {
    const shown = filledText(value);
    return shown === undefined ? undefined : replacedText(field, shown);
  }
  const source = sourceLocale(field) ?? "";
  return translated(value, locale ?? source, source)?.text;
}

interface RecordPicture {
  readonly field: FieldDef;
  readonly source: string;
}

function configuredPicture(def: ResourceDef, record: Row): RecordPicture | undefined {
  if (def.imageField === undefined) return undefined;
  const field = byName(def, def.imageField.split(".")[0]);
  const source = imageSource(get(record, def.imageField));
  return field === undefined || source === undefined ? undefined : { field, source };
}

function filledPictures(images: readonly FieldDef[], record: Row): readonly RecordPicture[] {
  return images.flatMap((field) => {
    const source = imageSource(record[field.name]);
    return source === undefined ? [] : [{ field, source }];
  });
}

function listedPhotos(fields: readonly FieldDef[], record: Row): readonly RecordPicture[] {
  return fields.filter(isPhotoList).flatMap((field) => {
    const [first] = galleryImages(field, record[field.name]);
    return first === undefined ? [] : [{ field, source: first.url }];
  });
}

function leadWord(name: string): string {
  return nameWords(name)[0] ?? "";
}

function linkedElsewhere(fields: readonly FieldDef[], summary: FieldDef): boolean {
  const lead = leadWord(summary.name);
  return fields.some(
    (field) =>
      field.type === "relation" &&
      (leadWord(field.name) === lead || leadWord(relationResource(field) ?? "").startsWith(lead)),
  );
}

function nestedPicture(fields: readonly FieldDef[], record: Row): RecordPicture | undefined {
  for (const field of fields) {
    const nested = record[field.name];
    if (field.fields === undefined || !isRecord(nested) || linkedElsewhere(fields, field)) continue;
    const [picture] = filledPictures(imageFields(field.fields), nested);
    if (picture !== undefined) return { field, source: picture.source };
  }
  return undefined;
}

function facePicture(def: ResourceDef, record: Row): RecordPicture | undefined {
  return (
    configuredPicture(def, record) ??
    filledPictures(imageFields(def.fields), record)[0] ??
    listedPhotos(def.fields, record)[0] ??
    nestedPicture(def.fields, record)
  );
}

export function coverField(
  def: ResourceDef,
  fields: readonly FieldDef[] = def.fields,
): FieldDef | undefined {
  const configured = def.imageField?.split(".")[0];
  return (
    fields.find((field) => field.name === configured && field.type === "image") ??
    coverFields(fields)[0]
  );
}

export function standInCover(def: ResourceDef, field: FieldDef, record: Row): string | undefined {
  return coverField(def)?.name === field.name ? recordCovers(def, record)[0] : undefined;
}

export function recordCovers(def: ResourceDef, record: Row): readonly string[] {
  const pictures = [
    configuredPicture(def, record),
    ...filledPictures(coverFields(def.fields), record),
    ...listedPhotos(def.fields, record),
  ];
  return uniq(pictures.flatMap((picture) => (picture === undefined ? [] : [picture.source])));
}

export function recordFace(def: ResourceDef, record: Row, locale?: string): RecordFace {
  const id = recordId(def, record);
  const title = titleField(def);
  const identity = identityField(def);
  const email = ownEmailField(def);
  const picture = facePicture(def, record);
  const image = primaryImage(def) ?? picture?.field;
  const person = isPerson(def);
  const color = recordColor(def, record);
  const name = person ? displayName(def, record) : undefined;
  return {
    id,
    title:
      (title === undefined ? undefined : fieldText(title, record[title.name], locale)) ??
      (identity === undefined ? undefined : fieldText(identity, record[identity.name], locale)),
    email: email === undefined ? undefined : filledText(record[email.name]),
    image: picture?.source,
    ...(picture === undefined ? {} : { imageField: picture.field.name }),
    pictured: image !== undefined,
    hueKey: `${def.name}:${String(id)}`,
    color,
    shape: person ? "person" : "thing",
    ...(name === undefined ? {} : { name }),
    mark: markOf(def, person, image !== undefined, color),
  };
}

const NAMING_KEYS = ["name", "title", "label"] as const;

export function plainText(value: unknown): string {
  if (Array.isArray(value))
    return value
      .map(plainText)
      .filter((text) => text !== "")
      .join(", ");
  if (!isRecord(value)) return value === null || value === undefined ? "" : String(value);
  const named = NAMING_KEYS.map((key) => value[key]).find((part) => typeof part === "string");
  return typeof named === "string" ? named : JSON.stringify(value);
}

export function relationKey(field: FieldDef, target: ResourceDef): string | undefined {
  const relation = field.relation ?? field.items?.relation;
  const key = relation !== undefined && "resource" in relation ? relation.key : undefined;
  return key === target.idField ? undefined : key;
}

export function relationResource(field: FieldDef): string | undefined {
  const relation = field.relation;
  return relation !== undefined && "resource" in relation ? relation.resource : undefined;
}

export function isSortableField(field: FieldDef): boolean {
  const relation = field.relation;
  const polymorphicValue =
    relation !== undefined &&
    "polymorphic" in relation &&
    relation.polymorphic.location === "value";
  return (
    field.writeOnly !== true &&
    field.sortable !== false &&
    (field.sortable === true || !["json", "object", "list", "translatable"].includes(field.type)) &&
    !polymorphicValue
  );
}
