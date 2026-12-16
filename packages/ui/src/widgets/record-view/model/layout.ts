import { isRecord, labelFromName } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { lowerCase, snakeCase, upperFirst } from "es-toolkit/string";
import {
  coverFields,
  dataShape,
  isContactList,
  isPhotoList,
  cellKind,
  isPerson,
  linkedResourceName,
  recordFields,
  listShape,
  periodField,
  relationResource,
  secondaryTemplates,
  threadPlan,
  titleField,
} from "@/entities/resource";
import type { FindResource } from "@/entities/resource";
import type { StatusStyles } from "@/shared/config";
import { isDated } from "@/shared/lib";

type Row = Readonly<Record<string, unknown>>;

export type RecordLead =
  { readonly kind: "money"; readonly field: FieldDef } | { readonly kind: "title" };

export type SectionKind = "text" | "items" | "list" | "object" | "gallery";

export interface RecordSection {
  readonly field: FieldDef;
  readonly kind: SectionKind;
}

export interface RecordLayout {
  readonly lead: RecordLead;
  readonly status: FieldDef | undefined;
  readonly facts: readonly FieldDef[];
  readonly links: readonly FieldDef[];
  readonly details: readonly FieldDef[];
  readonly sections: readonly RecordSection[];
  readonly dates: readonly FieldDef[];
  readonly created: FieldDef | undefined;
  readonly updated: FieldDef | undefined;
  readonly deductions: readonly FieldDef[];
  readonly image: FieldDef | undefined;
  readonly unions: readonly FieldDef[];
}

export interface RailPlan {
  readonly facts: readonly FieldDef[];
  readonly image: FieldDef | undefined;
  readonly relations: readonly FieldDef[];
  readonly contact: readonly FieldDef[];
  readonly unions: readonly FieldDef[];
  readonly details: readonly FieldDef[];
  readonly meta: readonly FieldDef[];
}

export interface LineItems {
  readonly quantity: FieldDef | undefined;
  readonly price: FieldDef | undefined;
  readonly total: (row: Readonly<Record<string, unknown>>) => number | undefined;
  readonly subtotal: number | undefined;
}

export interface EventPart {
  readonly key: string;
  readonly value: unknown;
  readonly money: boolean;
}

export interface TimelineEvent {
  readonly field: FieldDef;
  readonly item?: FieldDef;
  readonly at: string;
  readonly detail: readonly EventPart[];
}

export interface EmbeddedTable {
  readonly fields: readonly FieldDef[];
  readonly rows: readonly Row[];
}

const MAX_FACTS = 5;
const LEAD_MONEY = /(^|_)(total|amount)$/i;
const MONEY_KEY = /(^|_)(price|amount|total|cost|subtotal|fee|tax)$/i;
const ID_KEY = /_id$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const SAME_MOMENT_MS = 60_000;
const CREATED = /(^|_)created(_at|_on)?$/i;
const UPDATED = /(^|_)updated(_at|_on)?$/i;
const HIDDEN_ITEM_KEYS: ReadonlySet<string> = new Set(["id"]);
const QUANTITY_KEY = /(^|_)(qty|quantity|count|units)$/i;
const DEDUCTION = /(^|_)(refund(ed|s)?|discount(ed)?|credit(ed)?)$/i;
const DAY_MS = 86_400_000;
const PLAN = /^(scheduled|planned|expected|due|eta|deadline|sla|target)(_|$)/i;
const IDENTIFIER_LABEL = /(^|\s)ID$/;
const RICH_FORMATS: ReadonlySet<string> = new Set(["markdown", "html"]);
const PROSE_NAME =
  /^(notes?|descriptions?|body|summary|comment|message|details|reason|bio|about|content|instructions)$/i;

function isTwin(def: ResourceDef, field: FieldDef): boolean {
  if (!ID_KEY.test(field.name)) return false;
  const twin = field.name.replace(ID_KEY, "");
  return def.fields.some((candidate) => candidate.name === twin && candidate.type === "relation");
}

function leadOf(def: ResourceDef, fields: readonly FieldDef[]): RecordLead {
  if (titleField(def) !== undefined) return { kind: "title" };
  const money = fields.filter((field) => field.type === "money");
  const field = money.find((candidate) => LEAD_MONEY.test(candidate.name));
  return field === undefined ? { kind: "title" } : { kind: "money", field };
}

function leadDate(dates: readonly FieldDef[]): FieldDef | undefined {
  return (
    dates.find((field) => !CREATED.test(field.name) && !UPDATED.test(field.name)) ??
    dates.find((field) => CREATED.test(field.name))
  );
}

function syntheticKey(def: ResourceDef, field: FieldDef): boolean {
  const key = def.key ?? [];
  return field.name === def.idField && key.length > 1 && !key.includes(def.idField);
}

const NO_RESOURCES: FindResource = () => undefined;

export function recordLayout(
  def: ResourceDef,
  statuses: StatusStyles,
  find: FindResource = NO_RESOURCES,
): RecordLayout {
  const fields = recordFields(def).filter(
    (field) => !isTwin(def, field) && !syntheticKey(def, field),
  );
  const kinds = new Map(fields.map((field) => [field.name, cellKind(def, field, statuses)]));
  const kind = (field: FieldDef) => kinds.get(field.name);
  const lead = leadOf(def, fields);
  const status = fields.find((field) => kind(field) === "status");
  const sections: RecordSection[] = fields.flatMap((field): RecordSection[] => {
    if (field.format === "progress") return [];
    if (
      (kind(field) === "longText" || kind(field) === "text") &&
      (PROSE_NAME.test(snakeCase(field.name)) || RICH_FORMATS.has(field.format ?? ""))
    ) {
      return [{ field, kind: "text" }];
    }
    if (
      kind(field) === "translation" &&
      (field.items?.type === "text" || PROSE_NAME.test(snakeCase(field.name)))
    ) {
      return [{ field, kind: "text" }];
    }
    if (kind(field) === "gallery") return [{ field, kind: "gallery" }];
    if (kind(field) === "chips" && find(linkedResourceName(def, field)) !== undefined) return [];
    if (field.itemOperations !== undefined || field.catalog !== undefined)
      return [{ field, kind: "list" }];
    if (kind(field) === "json") return [{ field, kind: "items" }];
    if (kind(field) === "list" && !isContactList(field)) {
      return [{ field, kind: listShape(field) === "items" ? "items" : "list" }];
    }
    if (kind(field) === "object") return [{ field, kind: "object" }];
    return [];
  });
  const links = fields.filter((field) => kind(field) === "chips");
  const sectioned = new Set([
    ...sections.map((section) => section.field.name),
    ...links.map((field) => field.name),
  ]);
  const dates = fields.filter(isDated);
  const period = periodField(def)?.name;
  const titled = titleField(def)?.name ?? period;
  const isLead = (field: FieldDef) => lead.kind === "money" && field.name === lead.field.name;
  const id = shownKey(def, fields);
  const facts = [
    ...(id === undefined ? [] : [id]),
    ...fields.filter((field) => kind(field) === "email" || kind(field) === "phone"),
    ...fields.filter((field) => kind(field) === "relation" && relationResource(field) !== def.name),
    ...(lead.kind === "title" ? fields.filter((field) => kind(field) === "money") : []),
    ...[leadDate(dates.filter((field) => field.name !== period))].filter(
      (field) => field !== undefined,
    ),
    ...fields.filter((field) => kind(field) === "payment" || kind(field) === "code"),
  ].slice(0, MAX_FACTS);
  const created = dates.find((field) => CREATED.test(field.name));
  const updated = dates.find((field) => UPDATED.test(field.name));
  const shown = new Set([...facts, status, created, updated].map((field) => field?.name));
  const cover = coverField(def, fields);
  const details = fields.filter(
    (field) =>
      field.name !== titled &&
      !shown.has(field.name) &&
      !isLead(field) &&
      !sectioned.has(field.name) &&
      field.name !== cover?.name,
  );
  const deductions =
    lead.kind === "money"
      ? fields.filter((field) => field.type === "money" && DEDUCTION.test(field.name))
      : [];
  const photos = sections.some(
    (section) => section.kind === "gallery" && isPhotoList(section.field),
  );
  const image = photos ? undefined : cover;
  const unions = fields.filter((field) => kind(field) === "payment");
  return {
    lead,
    status,
    facts,
    links,
    details,
    sections,
    dates,
    created,
    updated,
    deductions,
    image,
    unions,
  };
}

function coverField(def: ResourceDef, fields: readonly FieldDef[]): FieldDef | undefined {
  const configured = def.imageField?.split(".")[0];
  return (
    fields.find((field) => field.name === configured && field.type === "image") ??
    coverFields(fields)[0]
  );
}

const CONTACT: ReadonlySet<string> = new Set(["email", "phone", "url"]);

function shownKey(def: ResourceDef, fields: readonly FieldDef[]): FieldDef | undefined {
  return fields.find((field) => field.name === def.idField && !syntheticKey(def, field));
}

const AUDIT = /^(created|updated|modified|deleted)_?by(_?id)?$/i;

export function scopedTitle(
  resource: string,
  name: string | undefined,
  own: string,
  scoped: (resource: string, name: string) => string,
): string {
  return name === undefined || own.includes(name) ? resource : scoped(resource, name);
}

function holdsParts(target: ResourceDef, find: FindResource): boolean {
  const shape = dataShape(target, find);
  return shape.status !== undefined || shape.start !== undefined;
}

export function siblingRelations(
  def: ResourceDef,
  relations: readonly FieldDef[],
  find: FindResource,
): readonly FieldDef[] {
  const key = def.key ?? [def.idField];
  const own = dataShape(def, find);
  const dated = own.start !== undefined || own.time !== undefined;
  return relations.filter((field) => {
    if ((key.length === 1 && key[0] === field.name) || AUDIT.test(field.name)) return false;
    const target = find(relationResource(field) ?? "");
    if (target === undefined) return true;
    return !isPerson(target) && (dated || holdsParts(target, find));
  });
}

export function railPlan(def: ResourceDef, layout: RecordLayout, statuses: StatusStyles): RailPlan {
  const fields = recordFields(def).filter((field) => !isTwin(def, field));
  const kind = (field: FieldDef) => cellKind(def, field, statuses);
  const relations = fields.filter(
    (field) => kind(field) === "relation" && relationResource(field) !== def.name,
  );
  const contact = fields.filter((field) => CONTACT.has(kind(field)) || isContactList(field));
  const id = shownKey(def, fields);
  const identifiers = fields.filter(
    (field) =>
      field.type === "string" && field.name !== def.idField && IDENTIFIER_LABEL.test(field.label),
  );
  const meta = [
    id !== undefined && relations.includes(id) ? undefined : id,
    ...identifiers,
    layout.created,
    layout.updated,
  ].filter((field) => field !== undefined);
  const covered = new Set(
    [...relations, ...contact, ...layout.unions, ...meta, layout.image].map((field) => field?.name),
  );
  const open = (field: FieldDef) => !covered.has(field.name);
  return {
    facts: [...(layout.status === undefined ? [] : [layout.status]), ...layout.facts.filter(open)],
    image: layout.image,
    relations,
    contact,
    unions: layout.unions,
    details: layout.details.filter(open),
    meta,
  };
}

export function leadMoney(def: ResourceDef): FieldDef | undefined {
  const lead = leadOf(def, recordFields(def));
  return lead.kind === "money" ? lead.field : undefined;
}

function timeOf(value: unknown): number | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

function itemEvents(field: FieldDef, value: unknown): TimelineEvent[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown): TimelineEvent[] => {
    if (!isRecord(item)) return [];
    const stamp = Object.entries(item).find(
      ([key, part]) => typeof part === "string" && ISO_DATETIME.test(part) && CREATED.test(key),
    );
    if (stamp === undefined || typeof stamp[1] !== "string") return [];
    const detail = Object.entries(item)
      .filter(([key, part]) => key !== stamp[0] && !HIDDEN_ITEM_KEYS.has(key) && part !== null)
      .map(([key, part]) => ({ key, value: part, money: MONEY_KEY.test(key) }));
    return [
      { field, at: stamp[1], detail, ...(field.items === undefined ? {} : { item: field.items }) },
    ];
  });
}

export function timelineEvents(
  layout: RecordLayout,
  record: Row,
  now: Date,
): readonly TimelineEvent[] {
  const { created, updated, status } = layout;
  const createdAt = created === undefined ? undefined : timeOf(record[created.name]);
  const lead = layout.dates.find((field) => field !== created && field !== updated);
  const leadAt = lead === undefined ? undefined : timeOf(record[lead.name]);
  const sameDay = (left: number | undefined, right: number | undefined) =>
    left !== undefined && right !== undefined && Math.abs(left - right) < DAY_MS;
  const own = layout.dates.flatMap((field): TimelineEvent[] => {
    if (PLAN.test(snakeCase(field.name))) return [];
    const value = record[field.name];
    const time = timeOf(value);
    if (time === undefined || typeof value !== "string") return [];
    if (field === created && lead !== undefined && sameDay(time, leadAt)) return [];
    if (field === updated) {
      if (createdAt !== undefined && Math.abs(time - createdAt) < SAME_MOMENT_MS) return [];
      const state = status === undefined ? undefined : record[status.name];
      return status === undefined || state === undefined || state === null
        ? [{ field, at: value, detail: [] }]
        : [
            {
              field: status,
              at: value,
              detail: [{ key: status.name, value: state, money: false }],
            },
          ];
    }
    return [{ field, at: value, detail: [] }];
  });
  const paidAt = createdAt !== undefined && created !== undefined ? created : lead;
  const paid = paidAt === undefined ? undefined : record[paidAt.name];
  const unions = layout.unions.flatMap((field): TimelineEvent[] =>
    isRecord(record[field.name]) && typeof paid === "string" && timeOf(paid) !== undefined
      ? [{ field, at: paid, detail: [] }]
      : [],
  );
  const items = layout.sections
    .filter((section) => section.kind === "items" && threadPlan(section.field) === undefined)
    .flatMap((section) => itemEvents(section.field, record[section.field.name]));
  return [...own, ...unions, ...items]
    .filter((event) => (timeOf(event.at) ?? Infinity) <= now.getTime())
    .sort((left, right) => (timeOf(right.at) ?? 0) - (timeOf(left.at) ?? 0));
}

function itemKeys(rows: readonly Row[]): string[] {
  return [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(
    (key) => !HIDDEN_ITEM_KEYS.has(key),
  );
}

function relatedName(key: string, has: (resource: string) => boolean): string | undefined {
  const base = key.replace(ID_KEY, "");
  return [`${base}s`, `${base}es`, base.replace(/y$/u, "ies"), base].find(has);
}

function itemField(
  key: string,
  rows: readonly Row[],
  has: (resource: string) => boolean,
): FieldDef {
  const base = {
    name: key,
    label: labelFromName(key.replace(ID_KEY, "")),
    nullable: true,
    readOnly: true,
    required: false,
  };
  const sample = rows.map((row) => row[key]).find((value) => value !== null && value !== undefined);
  const related = ID_KEY.test(key) ? relatedName(key, has) : undefined;
  if (related !== undefined) {
    return { ...base, type: "relation", relation: { resource: related, kind: "belongsTo" } };
  }
  if (typeof sample === "number")
    return { ...base, type: MONEY_KEY.test(key) ? "money" : "number" };
  if (typeof sample === "boolean") return { ...base, type: "boolean" };
  if (typeof sample === "string" && ISO_DATETIME.test(sample)) return { ...base, type: "datetime" };
  if (typeof sample === "string" && ISO_DATE.test(sample)) return { ...base, type: "date" };
  return { ...base, type: "string" };
}

function rowFields(rows: readonly Row[], has: (resource: string) => boolean): FieldDef[] {
  return itemKeys(rows).map((key) => {
    const sample = rows
      .map((row) => row[key])
      .find((value) => value !== null && value !== undefined);
    return isRecord(sample) || Array.isArray(sample)
      ? valueField(key, labelFromName(key.replace(ID_KEY, "")), sample, has)
      : itemField(key, rows, has);
  });
}

export function valueField(
  name: string,
  label: string,
  value: unknown,
  has: (resource: string) => boolean,
): FieldDef {
  const base = { name, label, nullable: true, readOnly: true, required: false };
  if (isRecord(value)) return { ...base, type: "object", fields: rowFields([value], has) };
  if (Array.isArray(value)) {
    const rows = value.filter(isRecord);
    const items: FieldDef =
      rows.length > 0 && rows.length === value.length
        ? { ...base, type: "object", fields: rowFields(rows, has) }
        : {
            ...itemField(
              name,
              value.map((item: unknown) => ({ [name]: item })),
              has,
            ),
            label,
          };
    return { ...base, type: "list", items };
  }
  return { ...itemField(name, [{ [name]: value }], has), label };
}

const PLACEHOLDER = /\{([^{}]+)\}/g;
const PLAIN_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["string", "integer", "number"]);

function plainLabel(name: string): string {
  return upperFirst(lowerCase(name));
}

function isPlainLabel(field: FieldDef): boolean {
  return field.label.toLowerCase() === plainLabel(field.name).toLowerCase();
}

function withDeclared(inferred: FieldDef, own: FieldDef | undefined): FieldDef {
  if (own === undefined) return inferred;
  return {
    ...inferred,
    ...own,
    label: isPlainLabel(own) ? inferred.label : own.label,
    ...(PLAIN_TYPES.has(own.type) && {
      type: inferred.type,
      ...(inferred.relation !== undefined && { relation: inferred.relation }),
    }),
  };
}

function folded(declared: readonly FieldDef[]): ReadonlySet<string> {
  return new Set(
    declared.flatMap((field) =>
      secondaryTemplates(field).flatMap((template) =>
        [...template.matchAll(PLACEHOLDER)].map((match) => match[1] ?? ""),
      ),
    ),
  );
}

function isScalar(value: unknown): boolean {
  return value === null || ["string", "number", "boolean"].includes(typeof value);
}

export function flatObjectField(
  field: FieldDef,
  value: unknown,
  has: (resource: string) => boolean,
): FieldDef | undefined {
  if (!isRecord(value)) return undefined;
  const values = Object.values(value);
  if (values.length === 0 || !values.every(isScalar)) return undefined;
  return valueField(field.name, field.label, value, has);
}

export function embeddedRows(
  value: unknown,
  has: (resource: string) => boolean,
  declared: readonly FieldDef[] = [],
): EmbeddedTable | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const rows = value.filter(isRecord);
  if (rows.length !== value.length) return undefined;
  const inline = folded(declared);
  const position = (name: string) => {
    const index = declared.findIndex((field) => field.name === name);
    return index === -1 ? declared.length : index;
  };
  const keys = itemKeys(rows)
    .filter((key) => !inline.has(key))
    .sort((left, right) => position(left) - position(right));
  return {
    fields: keys.map((key) =>
      withDeclared(
        itemField(key, rows, has),
        declared.find((field) => field.name === key),
      ),
    ),
    rows,
  };
}

export function lineItems(table: EmbeddedTable): LineItems {
  const quantity = table.fields.find(
    (field) =>
      (field.type === "number" || field.type === "integer") && QUANTITY_KEY.test(field.name),
  );
  const price = table.fields.find((field) => field.type === "money");
  const total = (row: Readonly<Record<string, unknown>>) => {
    if (quantity === undefined || price === undefined) return undefined;
    const count = row[quantity.name];
    const each = row[price.name];
    return typeof count === "number" && typeof each === "number" ? count * each : undefined;
  };
  const totals = table.rows.map(total);
  const subtotal = totals.every((value) => value !== undefined)
    ? totals.reduce<number>((sum, value) => sum + (value ?? 0), 0)
    : undefined;
  return { quantity, price, total, subtotal };
}

export function subtitleParts(
  title: string,
  parts: readonly (string | undefined)[],
): readonly string[] {
  return parts.filter((part): part is string => part !== undefined && part !== title);
}
