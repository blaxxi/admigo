import { compositeKeyParts, isRecord, nameWords } from "@admigo/core/primitives";
import type { FieldDef, Id, ResourceDef } from "@admigo/core";
import { fieldText, identityField, recordId, relationResource, titleField } from "./presentation";
import { embeddedDef } from "./embedded";
import { periodField, periodUnit } from "./period";
import type { PeriodUnit } from "@/shared/lib";

type Row = Readonly<Record<string, unknown>>;
type EnumValue = string | number;

export interface RelatedName {
  readonly title: string;
  readonly person: boolean;
}

export interface NameContext {
  readonly one: string;
  readonly locale?: string;
  readonly relation: (field: FieldDef, value: unknown) => RelatedName | undefined;
  readonly enumLabel: (field: FieldDef, value: EnumValue) => string;
  readonly joinIn: (member: string, group: string) => string;
  readonly acted: (actor: string, action: string) => string;
  readonly idText: (id: string) => string;
  readonly period: (value: string, unit: PeriodUnit) => string;
}

export interface NameRelation {
  readonly field: FieldDef;
  readonly resource: string;
  readonly id: Id;
}

const TEXT_NAMES = [
  "body",
  "notes",
  "note",
  "description",
  "content",
  "message",
  "comment",
  "text",
];
const EVENT_NAMES = ["action", "event", "verb"];
const TEXT_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "text", "translatable"]);
const EXCERPT_LENGTH = 52;
const MAX_RELATIONS = 2;
const READABLE_ID = /^[\w.-]{1,12}$/;
const SEPARATOR = " · ";
const KIND_NAMES: ReadonlySet<string> = new Set(["kind", "type", "category"]);
const CREATED_WORDS: readonly string[] = ["created", "at"];
const KIND_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "enum"]);
const ELLIPSIS = "…";

function textField(def: ResourceDef): FieldDef | undefined {
  for (const name of TEXT_NAMES) {
    const field = def.fields.find((candidate) => candidate.name === name);
    if (field !== undefined && TEXT_TYPES.has(field.type)) return field;
  }
  return undefined;
}

export function readableId(id: Id): boolean {
  if (typeof id === "number") return true;
  if (ownPart(id) !== undefined) return false;
  const mixed = /[a-z]/.test(id) && /[A-Z]/.test(id) && /\d/.test(id);
  return READABLE_ID.test(id) && !mixed;
}

function excerpt(text: string): string {
  const flat = text.replaceAll(/\s+/g, " ").trim();
  if (flat.length <= EXCERPT_LENGTH) return flat;
  const cut = flat.slice(0, EXCERPT_LENGTH + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}${ELLIPSIS}`;
}

function relationFields(def: ResourceDef): readonly FieldDef[] {
  return def.fields.filter(
    (field) => relationResource(field) !== undefined && field.relation?.kind === "belongsTo",
  );
}

function keyRelations(def: ResourceDef): readonly FieldDef[] {
  const key = def.key ?? [];
  return relationFields(def).filter(
    (field) => key.includes(field.name) || (key.length === 0 && field.name === def.idField),
  );
}

function eventText(def: ResourceDef, record: Row, ctx: NameContext): string | undefined {
  for (const name of EVENT_NAMES) {
    const field = def.fields.find((candidate) => candidate.name === name);
    const value = field === undefined ? undefined : record[field.name];
    if (field === undefined || (typeof value !== "string" && typeof value !== "number")) continue;
    if (value === "") continue;
    return field.type === "enum" ? ctx.enumLabel(field, value) : String(value);
  }
  return undefined;
}

export function verbField(def: ResourceDef): FieldDef | undefined {
  return EVENT_NAMES.flatMap((name) => def.fields.filter((field) => field.name === name))[0];
}

export function isEvent(def: ResourceDef): boolean {
  return EVENT_NAMES.some((name) => def.fields.some((field) => field.name === name));
}

function ownText(field: FieldDef | undefined, record: Row, locale?: string): string | undefined {
  if (field === undefined) return undefined;
  const text = fieldText(field, record[field.name], locale)?.trim();
  return text === undefined || text === "" ? undefined : text;
}

function related(
  fields: readonly FieldDef[],
  record: Row,
  ctx: NameContext,
): readonly RelatedName[] {
  return fields.flatMap((field) => {
    const name = ctx.relation(field, record[field.name]);
    return name === undefined ? [] : [name];
  });
}

function composed(names: readonly RelatedName[], ctx: NameContext) {
  const [first, second] = names;
  if (first === undefined) return undefined;
  if (second === undefined) return first.title;
  if (first.person !== second.person)
    return first.person
      ? ctx.joinIn(first.title, second.title)
      : ctx.joinIn(second.title, first.title);
  return `${first.title}${SEPARATOR}${second.title}`;
}

function byTargetId(field: FieldDef): boolean {
  return field.relation === undefined || !("key" in field.relation);
}

function identityRelations(def: ResourceDef): readonly FieldDef[] {
  const keyed = keyRelations(def).filter(byTargetId);
  return keyed.length > 0 ? keyed.slice(0, MAX_RELATIONS) : [];
}

function contextRelations(def: ResourceDef): readonly FieldDef[] {
  return relationFields(def).filter(byTargetId).slice(0, MAX_RELATIONS);
}

function subjectName(def: ResourceDef, record: Row, locale?: string): string | undefined {
  for (const field of def.fields) {
    const embedded = embeddedDef(field);
    const value = record[field.name];
    if (embedded === undefined || !isRecord(value)) continue;
    const name = directName(embedded, value, locale);
    if (name !== undefined) return name;
  }
  return undefined;
}

export function directName(def: ResourceDef, record: Row, locale?: string): string | undefined {
  return ownText(titleField(def), record, locale) ?? ownText(identityField(def), record, locale);
}

function kindParts(def: ResourceDef): { kind: FieldDef; created: FieldDef } | undefined {
  const kind = def.fields.find(
    (field) => KIND_TYPES.has(field.type) && KIND_NAMES.has(field.name.toLowerCase()),
  );
  const created = def.fields.find(
    (field) =>
      field.type === "datetime" && nameWords(field.name).join(" ") === CREATED_WORDS.join(" "),
  );
  return kind === undefined || created === undefined ? undefined : { kind, created };
}

export function kindField(def: ResourceDef): FieldDef | undefined {
  if (titleField(def) !== undefined || identityField(def) !== undefined) return undefined;
  return kindParts(def)?.kind;
}

function kindName(def: ResourceDef, record: Row, ctx: NameContext): string | undefined {
  const parts = kindParts(def);
  if (parts === undefined) return undefined;
  const value = record[parts.kind.name];
  const when = record[parts.created.name];
  if (typeof value !== "string" || value === "") return undefined;
  if (typeof when !== "string" || when === "") return undefined;
  return `${ctx.enumLabel(parts.kind, value)}${SEPARATOR}${ctx.period(when, "day")}`;
}

export function recordName(def: ResourceDef, record: Row, ctx: NameContext): string {
  const direct = directName(def, record, ctx.locale);
  if (direct !== undefined) return direct;
  const period = periodField(def);
  const unit = period === undefined ? undefined : periodUnit(period);
  const when = period === undefined ? undefined : record[period.name];
  if (unit !== undefined && typeof when === "string" && when !== "") return ctx.period(when, unit);
  const identity = composed(related(identityRelations(def), record, ctx), ctx);
  if (identity !== undefined) return identity;
  const subject = subjectName(def, record, ctx.locale);
  if (subject !== undefined) return `${ctx.one}${SEPARATOR}${subject}`;
  const text = ownText(textField(def), record, ctx.locale);
  if (text !== undefined) return excerpt(text);
  const event = eventText(def, record, ctx);
  const actor = related(relationFields(def), record, ctx).find((name) => name.person);
  if (event !== undefined && actor !== undefined) return ctx.acted(actor.title, event);
  const id = recordId(def, record);
  if (id !== undefined && readableId(id)) return ctx.idText(String(id));
  const context = composed(related(contextRelations(def), record, ctx), ctx);
  if (context !== undefined) return context;
  const kinded = kindName(def, record, ctx);
  if (kinded !== undefined) return kinded;
  return id === undefined ? ctx.one : ctx.idText(shortId(id));
}

export function nameRelations(def: ResourceDef, record: Row): readonly NameRelation[] {
  if (directName(def, record) !== undefined || periodField(def) !== undefined) return [];
  const identity = identityRelations(def);
  const id = recordId(def, record);
  const named =
    identity.length > 0 ||
    ownText(textField(def), record) !== undefined ||
    (id !== undefined && readableId(id));
  const fields = isEvent(def)
    ? relationFields(def).filter(byTargetId)
    : named
      ? identity
      : contextRelations(def);
  return fields.flatMap((field) => {
    const resource = relationResource(field);
    const value = record[field.name];
    if (resource === undefined || isRecord(value)) return [];
    return typeof value === "string" || typeof value === "number"
      ? [{ field, resource, id: value }]
      : [];
  });
}

const SHORT_END = 4;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const GLOBAL_ID = /^[A-Z][A-Za-z0-9]*:(.+)$/;
const BASE64_BLOCK = 4;

function ownPart(id: string): string | undefined {
  if (id.length % BASE64_BLOCK !== 0 || !BASE64.test(id)) return undefined;
  let decoded: string;
  try {
    decoded = atob(id);
  } catch {
    return undefined;
  }
  return GLOBAL_ID.exec(decoded)?.[1];
}

const KEY_JOIN = " · ";

export function titleId(id: Id): string | undefined {
  const parts = compositeKeyParts(id);
  if (parts !== undefined) return parts.map(shortId).join(KEY_JOIN);
  if (readableId(id)) return String(id);
  const own = ownPart(String(id));
  return own !== undefined && readableId(own) ? own : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;
const LONG_HEX = /^(?=.*\d)[0-9a-f]{16,}$/i;
const LONG_DIGITS = /^\d{16,}$/;
const DENSE = /^[A-Za-z0-9]{12,}$/;

export function isOpaqueId(id: Id): boolean {
  const text = String(id);
  if (typeof id === "number") return LONG_DIGITS.test(text);
  if (ownPart(text) !== undefined) return true;
  if (UUID.test(text) || ULID.test(text) || LONG_HEX.test(text) || LONG_DIGITS.test(text))
    return true;
  return DENSE.test(text) && /[a-z]/.test(text) && /[A-Z]/.test(text) && /\d/.test(text);
}

export function shortId(id: Id): string {
  const parts = compositeKeyParts(id);
  if (parts !== undefined) return parts.map(shortId).join(KEY_JOIN);
  const own = ownPart(String(id));
  if (own !== undefined) return shortId(own);
  if (readableId(id) || !isOpaqueId(id)) return String(id);
  const text = String(id);
  return `${text.slice(0, SHORT_END)}${ELLIPSIS}${text.slice(-SHORT_END)}`;
}

const TELLING: ReadonlySet<FieldDef["type"]> = new Set([
  "enum",
  "date",
  "datetime",
  "integer",
  "number",
  "money",
]);

export function distinctField(
  def: ResourceDef,
  groups: readonly (readonly Row[])[],
): FieldDef | undefined {
  const title = titleField(def);
  return def.fields.find(
    (field) =>
      field !== title &&
      field.name !== def.idField &&
      field.writeOnly !== true &&
      TELLING.has(field.type) &&
      groups.every(
        (rows) =>
          new Set(rows.map((row) => JSON.stringify(row[field.name] ?? null))).size === rows.length,
      ),
  );
}
