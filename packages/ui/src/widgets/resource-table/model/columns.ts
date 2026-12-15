import { isEventDateName, isRecord, labelFromName, nameWords } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import {
  defaultQuery,
  defaultView,
  dueField,
  postBody,
  listShape,
  cellKind,
  shownKind,
  isEvent,
  verbField,
  listedFields,
  listViews,
  titleField,
  unionVariant,
  relationResource,
  isSortableField,
  periodField,
  scheduleStart,
  embeddedDef,
  numberRole,
} from "@/entities/resource";
import type { CellKind } from "@/entities/resource";
import type { FieldDisplay, FieldSettings, StatusStyles } from "@/shared/config";
import { ESSENTIAL } from "./sizing";

export type Row = Readonly<Record<string, unknown>>;

export interface ColumnSpec {
  readonly id: string;
  readonly field: FieldDef;
  readonly kind: CellKind;
  readonly sortable: boolean;
  readonly read: (row: Row) => unknown;
  readonly locale?: string;
  readonly emptyAtZero?: boolean;
  readonly actions?: true;
}

const PART_SEPARATOR = ".";
const TIMESTAMP = /(^|_)(created|updated|deleted)(_at|_on)?$/i;
const FOREIGN_KEY = /_id$/i;
const COUNT = /(^|_)count$|[a-z]Count$/;
const COORDINATE = /^(lat|latitude|lng|lon|long|longitude)$/i;
const NEVER_DEFAULT: ReadonlySet<CellKind> = new Set(["image", "json", "longText", "object"]);
const LAST_RANK = Number.MAX_SAFE_INTEGER;
const RANK: Readonly<Record<CellKind, number>> = {
  primary: 0,
  relation: 1,
  status: 2,
  money: 3,
  tag: 4,
  text: 5,
  email: 5,
  phone: 5,
  url: 5,
  number: 5,
  year: 5,
  code: 5,
  color: 4,
  boolean: 5,
  payment: 6,
  id: 7,
  date: 8,
  datetime: 8,
  longText: 9,
  image: 9,
  translation: 5,
  list: 6,
  gallery: 2,
  chips: 4,
  object: 9,
  json: 9,
  custom: 5,
};

function isBulky(column: ColumnSpec): boolean {
  if (column.kind === "translation") return column.field.items?.type === "text";
  return column.kind === "list" && listShape(column.field) === "items";
}

function foreignKeyTwin(def: ResourceDef, field: FieldDef): string | undefined {
  if (field.type !== "relation") return undefined;
  const key = `${field.name}_id`;
  return def.fields.some((candidate) => candidate.name === key) ? key : undefined;
}

function fieldColumn(
  def: ResourceDef,
  field: FieldDef,
  statuses: StatusStyles,
  custom: (field: FieldDef) => boolean,
  display?: FieldDisplay,
): ColumnSpec {
  const twin = foreignKeyTwin(def, field);
  const kind = shownKind(cellKind(def, field, statuses), display);
  return {
    id: field.name,
    field,
    kind: kind !== "primary" && custom(field) ? "custom" : kind,
    sortable: isSortableField(field),
    ...(field.type === "integer" && COUNT.test(field.name) ? { emptyAtZero: true } : {}),
    read: (row) => {
      const value = row[field.name];
      return (value === undefined || value === null) && twin !== undefined ? row[twin] : value;
    },
  };
}

function partColumns(field: FieldDef): ColumnSpec[] {
  const union = field.union;
  if (union === undefined) return [];
  const seen = new Set<string>();
  return union.variants.flatMap((variant) =>
    variant.fields.flatMap((part): ColumnSpec[] => {
      if (part.type !== "date" && part.type !== "datetime") return [];
      if (seen.has(part.name)) return [];
      seen.add(part.name);
      return [
        {
          id: `${field.name}${PART_SEPARATOR}${part.name}`,
          field: part,
          kind: part.type,
          sortable: false,
          read: (row) => {
            const value = row[field.name];
            if (!isRecord(value)) return undefined;
            const active = unionVariant(union, value);
            return active?.fields.some((candidate) => candidate.name === part.name) === true
              ? value[part.name]
              : undefined;
          },
        },
      ];
    }),
  );
}

function localeColumns(field: FieldDef): ColumnSpec[] {
  if (field.type !== "translatable") return [];
  return (field.locales ?? []).map((locale) => ({
    id: `${field.name}${PART_SEPARATOR}${locale}`,
    field,
    kind: "translation",
    sortable: false,
    locale,
    read: (row) => {
      const value = row[field.name];
      return isRecord(value) ? value[locale] : undefined;
    },
  }));
}

function isSelfParent(def: ResourceDef, field: FieldDef): boolean {
  return field.type === "relation" && relationResource(field) === def.name;
}

function hasObjectTwin(def: ResourceDef, field: FieldDef): boolean {
  if (!FOREIGN_KEY.test(field.name)) return false;
  const twin = field.name.replace(FOREIGN_KEY, "");
  return def.fields.some((candidate) => candidate.name === twin && candidate.type === "relation");
}

export function availableColumns(
  def: ResourceDef,
  statuses: StatusStyles,
  custom: (field: FieldDef) => boolean = () => false,
  display: Readonly<Record<string, FieldDisplay>> = {},
): ColumnSpec[] {
  return listedFields(def).flatMap((field) => {
    if (hasObjectTwin(def, field) || isSelfParent(def, field)) return [];
    const own = fieldColumn(def, field, statuses, custom, display[field.name]);
    if (own.kind === "payment") return [own, ...partColumns(field)];
    return [own, ...localeColumns(field)];
  });
}

export function actionColumns(
  def: ResourceDef,
  fields: FieldSettings | undefined,
  statuses: StatusStyles,
): ColumnSpec[] {
  return Object.entries(fields?.[def.name] ?? {}).flatMap(([name, display]) =>
    (display.actions === undefined && display.links === undefined) ||
    def.fields.some((field) => field.name === name)
      ? []
      : [
          {
            ...fieldColumn(
              def,
              {
                name,
                label: labelFromName(name),
                type: "string",
                nullable: true,
                readOnly: true,
                required: false,
                sortable: false,
                filterOps: [],
                emptyText: "",
              },
              statuses,
              () => false,
            ),
            actions: true,
          },
        ],
  );
}

function isPart(column: ColumnSpec): boolean {
  return column.locale === undefined && column.id !== column.field.name;
}

function rank(column: ColumnSpec): number {
  const dated = column.kind === "date" || column.kind === "datetime";
  if (dated && (TIMESTAMP.test(column.id) || isPart(column))) return RANK.datetime + 1;
  return RANK[column.kind];
}

const UPDATED = /^(updated|modified|changed|edited)(_?(at|on))?$/i;
const CREATED = /^(created|inserted|posted|added)(_?(at|on))?$/i;
const UUID_FORMATS: ReadonlySet<string> = new Set(["uuid", "guid", "ulid", "cuid"]);

function isSurrogateKey(def: ResourceDef, column: ColumnSpec): boolean {
  const field = column.field;
  return (
    field.name === def.idField &&
    field.type === "string" &&
    (UUID_FORMATS.has(field.format ?? "") || field.readOnly)
  );
}

function isEchoedTimestamp(def: ResourceDef, column: ColumnSpec): boolean {
  return (
    UPDATED.test(column.field.name) &&
    def.fields.some((field) => CREATED.test(field.name) && field.writeOnly !== true)
  );
}

const ECHO_WORDS: ReadonlySet<string> = new Set(["title", "name", "label"]);
const KEY_WORD = "id";

function isEchoedKey(def: ResourceDef, column: ColumnSpec): boolean {
  const words = nameWords(column.field.name);
  const stem = words.at(-1) === KEY_WORD ? words.slice(0, -1) : words;
  if (stem.length === 0) return false;
  return def.fields.some((field) => {
    const echo = nameWords(field.name);
    return (
      field.name !== column.field.name &&
      echo.length === stem.length + 1 &&
      ECHO_WORDS.has(echo.at(-1) ?? "") &&
      stem.every((word, index) => echo[index] === word)
    );
  });
}

export function defaultColumnIds(
  def: ResourceDef,
  columns: readonly ColumnSpec[],
): readonly string[] {
  const named = titleField(def) !== undefined;
  const pictured = named && def.fields.some((field) => field.type === "image");
  const period = periodField(def)?.name;
  const event = isEvent(def);
  const body = postBody(def)?.name;
  const payload = (column: ColumnSpec) =>
    (event && column.kind === "json") || column.field.name === body;
  const told = event && columns.some((column) => column.kind === "json");
  const verb = told ? verbField(def)?.name : undefined;
  const order = (column: ColumnSpec) =>
    column.id === period
      ? RANK.primary
      : payload(column)
        ? RANK.tag
        : told && column.kind === "primary"
          ? LAST_RANK
          : rank(column);
  return columns
    .map((column, index) => ({ column, index }))
    .filter(
      ({ column }) =>
        column.locale === undefined &&
        column.field.name !== verb &&
        (!NEVER_DEFAULT.has(column.kind) || payload(column)) &&
        !isBulky(column) &&
        !(named && (column.kind === "id" || column.kind === "color")) &&
        !(pictured && column.kind === "gallery") &&
        !isSurrogateKey(def, column) &&
        !(column.kind === "number" && COORDINATE.test(column.field.name)) &&
        !isEchoedTimestamp(def, column) &&
        !(column.kind !== "primary" && isEchoedKey(def, column)),
    )
    .sort((left, right) => order(left.column) - order(right.column) || left.index - right.index)
    .map(({ column }) => column.id);
}

export function pickColumns(columns: readonly ColumnSpec[], ids: readonly string[]): ColumnSpec[] {
  return ids.flatMap((id) => columns.filter((column) => column.id === id));
}

const META_DATE = /(^|_)(created|updated|modified|changed|edited|inserted|deleted)(_?(at|on))?$/i;
const AUDIT_ACTOR = /(^|_)(created|updated|modified|deleted)_?by(_?id)?$/i;
const SPARE_KINDS: ReadonlySet<CellKind> = new Set([
  "text",
  "longText",
  "url",
  "object",
  "list",
  "gallery",
  "image",
  "color",
  "boolean",
  "translation",
]);
const TIMES: ReadonlySet<CellKind> = new Set(["date", "datetime"]);
const MOSTLY_EMPTY = 0.3;
const EMAIL_NAME = /(^|_)e?mail(_?address)?$/i;

export const HIDE_TIERS = {
  empty: 0,
  audit: 1,
  id: 2,
  spare: 3,
  fact: 4,
  secondary: 5,
  viewed: 6,
  key: 7,
  lead: 8,
} as const;

export interface HideContext {
  readonly keep?: ReadonlySet<string>;
  readonly fill?: ReadonlyMap<string, number>;
  readonly beside?: string;
}

export function sizingKind(column: ColumnSpec): CellKind {
  if (column.kind === "text" && EMAIL_NAME.test(column.field.name)) return "email";
  if (column.kind === "object" && embeddedDef(column.field) !== undefined) return "relation";
  if (column.kind === "code" && numberRole(column.field) === "identifier") return "id";
  return column.kind;
}

export function isAuditDate(column: ColumnSpec): boolean {
  return TIMES.has(sizingKind(column)) && META_DATE.test(column.field.name);
}

function isDate(field: FieldDef): boolean {
  return field.type === "date" || field.type === "datetime";
}

function eventDate(def: ResourceDef): FieldDef | undefined {
  return def.fields.find(
    (field) => isDate(field) && !field.nullable && isEventDateName(field.name),
  );
}

export function drivingDates(def: ResourceDef): ReadonlySet<string> {
  const sorted = defaultQuery(def).sort[0]?.field;
  const sortedDate = def.fields.find((field) => field.name === sorted && isDate(field));
  const ownSorted =
    sortedDate === undefined || META_DATE.test(sortedDate.name) ? undefined : sortedDate;
  const lead = [dueField(def), scheduleStart(def), ownSorted, eventDate(def), sortedDate].find(
    (field) => field !== undefined,
  );
  return new Set(lead === undefined ? [] : [lead.name]);
}

function ownTier(def: ResourceDef, column: ColumnSpec, driving: ReadonlySet<string>): number {
  const kind = sizingKind(column);
  const name = column.field.name;
  if (kind === "primary")
    return titleField(def) === undefined && isEvent(def) ? HIDE_TIERS.id : ESSENTIAL;
  if (kind === "json" && isEvent(def)) return ESSENTIAL;
  if (name === postBody(def)?.name) return HIDE_TIERS.key;
  if (TIMES.has(kind) && META_DATE.test(name) && !driving.has(name)) return HIDE_TIERS.audit;
  if (kind === "id" || kind === "code") return HIDE_TIERS.id;
  if (kind === "relation" && AUDIT_ACTOR.test(name)) return HIDE_TIERS.spare;
  if (SPARE_KINDS.has(kind) || kind === "json") return HIDE_TIERS.spare;
  if (TIMES.has(kind) && isPart(column)) return HIDE_TIERS.spare;
  if (TIMES.has(kind)) return driving.has(name) ? HIDE_TIERS.lead : HIDE_TIERS.fact;
  if (kind === "chips") return HIDE_TIERS.secondary;
  return HIDE_TIERS.fact;
}

const FIRST_OF_KIND: Readonly<Partial<Record<CellKind, number>>> = {
  status: ESSENTIAL,
  relation: HIDE_TIERS.key,
  email: HIDE_TIERS.key,
  money: HIDE_TIERS.key,
};
const LATER_OF_KIND: Readonly<Partial<Record<CellKind, number>>> = {
  relation: HIDE_TIERS.secondary,
  email: HIDE_TIERS.secondary,
};

export function hideTiers(
  def: ResourceDef,
  columns: readonly ColumnSpec[],
  context: HideContext = {},
): ReadonlyMap<string, number> {
  const driving = drivingDates(def);
  const viewed = new Set(
    listViews(def).flatMap((view) => view.query.filters.map((filter) => filter.field)),
  );
  const seen = new Set<CellKind>();
  return new Map(
    columns.map((column) => {
      const kind = sizingKind(column);
      if (context.beside !== undefined && relationResource(column.field) === context.beside)
        return [column.id, HIDE_TIERS.spare];
      const own = ownTier(def, column, driving);
      const first = FIRST_OF_KIND[kind];
      const ranked =
        own !== HIDE_TIERS.fact || first === undefined
          ? own
          : seen.has(kind)
            ? (LATER_OF_KIND[kind] ?? HIDE_TIERS.fact)
            : first;
      if (first !== undefined && own === HIDE_TIERS.fact) seen.add(kind);
      if (ranked < HIDE_TIERS.viewed && viewed.has(column.field.name))
        return [column.id, context.keep?.has(column.id) === true ? ESSENTIAL : HIDE_TIERS.viewed];
      if (context.keep?.has(column.id) === true || ranked >= ESSENTIAL)
        return [column.id, ESSENTIAL];
      const fill = context.fill?.get(column.id);
      return [column.id, fill !== undefined && fill < MOSTLY_EMPTY ? HIDE_TIERS.empty : ranked];
    }),
  );
}

export function relatedColumnIds(
  def: ResourceDef,
  columns: readonly ColumnSpec[],
  named?: readonly string[],
): readonly string[] {
  if (named !== undefined) return named;
  const ids = defaultView(def)?.columns ?? defaultColumnIds(def, columns);
  if (def.operations.get) return ids;
  const opaque = new Set(
    columns.filter((column) => column.field.name === def.idField).map((column) => column.id),
  );
  return ids.filter((id) => !opaque.has(id));
}
