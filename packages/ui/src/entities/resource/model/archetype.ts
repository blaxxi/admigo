import { coverFields } from "./field-roles";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { LIST_ARCHETYPES, RECORD_SHAPES } from "@/shared/config";
import type { ListArchetype, RecordShape } from "@/shared/config";
import { boardFields } from "./board";
import { isGallery } from "./gallery";
import { isHierarchical } from "./hierarchy";
import { ownEmailField, relationResource, titleField } from "./presentation";
import { isAssigneeName, snakeName } from "./vocabulary";

export type FindResource = (name: string) => ResourceDef | undefined;

export interface DataShape {
  readonly title: FieldDef | undefined;
  readonly image: FieldDef | undefined;
  readonly avatar: FieldDef | undefined;
  readonly email: FieldDef | undefined;
  readonly phone: FieldDef | undefined;
  readonly person: FieldDef | undefined;
  readonly role: FieldDef | undefined;
  readonly status: FieldDef | undefined;
  readonly start: FieldDef | undefined;
  readonly end: FieldDef | undefined;
  readonly latitude: FieldDef | undefined;
  readonly longitude: FieldDef | undefined;
  readonly body: FieldDef | undefined;
  readonly event: FieldDef | undefined;
  readonly time: FieldDef | undefined;
  readonly period: FieldDef | undefined;
  readonly description: FieldDef | undefined;
  readonly metrics: readonly FieldDef[];
  readonly content: readonly FieldDef[];
}

export interface ArchetypeChoice {
  readonly wanted?: string | undefined;
  readonly configured?: string | undefined;
}

const AVATAR = /^(avatar|portrait|headshot|profile_(photo|picture|image))(_?url)?$/i;
const PHONE = /^(phone|telephone|mobile|tel)$/i;
const ROLE = /^(role|title|position|kind|type)$/i;
const LEADS: readonly ListArchetype[] = ["map", "feed", "timeline", "board", "gallery"];
const BODY = /^(body|message|content|text|comment|notes?|summary)$/i;
const DESCRIPTION = /^(description|body|details|content|summary|notes?)$/i;
const EVENT = /^(action|event|verb|kind|type|category)$/i;
const CREATED =
  /^(created|occurred|happened|logged|recorded|sent|received)(_?at|_?on)?$|^(at|ts|timestamp|time)$/i;
const START =
  /^(starts?|start_date|begins?|begin_date|from|scheduled_start|planned_start|start_time)(_?(at|on))?$/i;
const END =
  /^(ends?|end_date|finish(es)?|until|to|scheduled_end|planned_end|end_time)(_?(at|on))?$/i;
const DUE = /^(due|deadline|scheduled|due_date|target_date|date)(_?(at|on))?$/i;
const PERIOD = /^(month|week|day|date|period|bucket|hour|year|quarter)(_?(at|on|start))?$/i;
const LATITUDE = /^(lat|latitude)$/i;
const ORDINAL = /^(sequence|seq|position|stop_number|order_index)$/i;
const LONGITUDE = /^(lng|lon|long|longitude)$/i;
const META = /^(created|updated|deleted|modified)(_?(at|on|by))?$/i;
const DATES: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);
const NUMBERS: ReadonlySet<FieldDef["type"]> = new Set(["number", "integer", "money"]);
const TEXTS: ReadonlySet<FieldDef["type"]> = new Set(["text", "string", "translatable"]);
const LOOKUP_PARTS: ReadonlySet<FieldDef["type"]> = new Set(["string", "text", "enum"]);
const MAX_LOOKUP_FIELDS = 3;
const MAX_REFERENCE_FIELDS = 4;
const MIN_METRICS = 2;
const NATURAL: readonly ListArchetype[] = [
  "map",
  "feed",
  "chart",
  "directory",
  "lookup",
  "gallery",
  "timeline",
  "calendar",
];

function named(def: ResourceDef, pattern: RegExp, types: ReadonlySet<FieldDef["type"]>) {
  return def.fields.find((field) => types.has(field.type) && pattern.test(snakeName(field.name)));
}

function isOwnField(def: ResourceDef, field: FieldDef): boolean {
  return field.name !== def.idField && !field.name.startsWith("_") && field.writeOnly !== true;
}

function isListed(field: FieldDef): boolean {
  return field.absentFrom?.includes("list") !== true;
}

function coverOf(fields: readonly FieldDef[]): FieldDef | undefined {
  return (
    coverFields(fields).find((field) => !AVATAR.test(snakeName(field.name))) ??
    fields.find((field) => isGallery(field))
  );
}

function personLike(def: ResourceDef | undefined): boolean {
  if (def === undefined || titleField(def) === undefined) return false;
  return (
    ownEmailField(def) !== undefined ||
    def.fields.some((field) => field.type === "image" && AVATAR.test(snakeName(field.name)))
  );
}

function personReference(def: ResourceDef, find: FindResource): FieldDef | undefined {
  return def.fields.find((field) => {
    if (field.type !== "relation" || field.relation?.kind !== "belongsTo") return false;
    const target = relationResource(field);
    return target !== undefined && target !== def.name && personLike(find(target));
  });
}

function pairedEnd(def: ResourceDef, start: FieldDef): FieldDef | undefined {
  const twin = snakeName(start.name)
    .replace(/start(s)?/, "end$1")
    .replace(/begin(s)?/, "end$1");
  return (
    def.fields.find((field) => snakeName(field.name) === twin && DATES.has(field.type)) ??
    named(def, END, DATES)
  );
}

export function scheduleStart(def: ResourceDef): FieldDef | undefined {
  return named(def, START, DATES) ?? named(def, DUE, DATES);
}

export function scheduleEnd(def: ResourceDef, start: FieldDef): FieldDef | undefined {
  return named(def, START, DATES) === start ? pairedEnd(def, start) : undefined;
}

export function dataShape(def: ResourceDef, find: FindResource): DataShape {
  const title = titleField(def);
  const own = def.fields.filter((field) => isOwnField(def, field));
  const start = named(def, START, DATES);
  const end = start === undefined ? undefined : pairedEnd(def, start);
  const due = start === undefined ? named(def, DUE, DATES) : undefined;
  const latitude = named(def, LATITUDE, NUMBERS);
  const longitude = named(def, LONGITUDE, NUMBERS);
  const metrics = own.filter(
    (field) =>
      NUMBERS.has(field.type) &&
      field !== latitude &&
      field !== longitude &&
      field.type !== "money",
  );
  return {
    title,
    image: coverOf(own.filter(isListed)) ?? coverOf(own),
    avatar: own.find((field) => AVATAR.test(snakeName(field.name)) && field.type === "image"),
    email: ownEmailField(def),
    phone: own.find((field) => field.type === "string" && PHONE.test(snakeName(field.name))),
    person: personReference(def, find),
    role: own.find(
      (field) => field.type === "enum" && ROLE.test(snakeName(field.name)) && field !== title,
    ),
    status: own.find((field) => field.type === "enum" && (field.enumValues?.length ?? 0) > 0),
    start: start ?? due,
    end,
    latitude,
    longitude,
    body: own.find(
      (field) => TEXTS.has(field.type) && BODY.test(snakeName(field.name)) && field !== title,
    ),
    event: own.find(
      (field) =>
        (TEXTS.has(field.type) || field.type === "enum") && EVENT.test(snakeName(field.name)),
    ),
    time: own.find((field) => DATES.has(field.type) && CREATED.test(snakeName(field.name))),
    period: own.find((field) => DATES.has(field.type) && PERIOD.test(snakeName(field.name))),
    description: own.find(
      (field) =>
        (field.type === "text" || field.type === "translatable") &&
        DESCRIPTION.test(snakeName(field.name)) &&
        field !== title,
    ),
    metrics,
    content: own.filter((field) => !META.test(snakeName(field.name))),
  };
}

function editable(def: ResourceDef): boolean {
  return def.operations.create && def.operations.update;
}

function isLookup(def: ResourceDef, shape: DataShape): boolean {
  if (shape.title === undefined || shape.image !== undefined || isHierarchical(def)) return false;
  const parts = shape.content.filter((field) => field.type !== "relation" || field === shape.title);
  return (
    editable(def) &&
    parts.length <= MAX_LOOKUP_FIELDS &&
    parts.every((field) => LOOKUP_PARTS.has(field.type)) &&
    shape.content.every((field) => field.type !== "relation")
  );
}

function isDirectory(def: ResourceDef, shape: DataShape): boolean {
  if (shape.title !== undefined) return shape.email !== undefined || shape.avatar !== undefined;
  return (
    shape.person !== undefined &&
    shape.body === undefined &&
    shape.content.filter((field) => field.type !== "relation" || field === shape.person).length <=
      MAX_REFERENCE_FIELDS
  );
}

function isFeed(shape: DataShape): boolean {
  return (
    shape.title === undefined &&
    shape.time !== undefined &&
    (shape.body !== undefined || shape.event !== undefined)
  );
}

function isChart(shape: DataShape): boolean {
  return (
    shape.title === undefined &&
    shape.body === undefined &&
    shape.event === undefined &&
    shape.status === undefined &&
    (shape.period ?? shape.time) !== undefined &&
    shape.metrics.length >= MIN_METRICS
  );
}

function fits(def: ResourceDef, shape: DataShape, archetype: ListArchetype): boolean {
  switch (archetype) {
    case "map":
      return shape.latitude !== undefined && shape.longitude !== undefined;
    case "feed":
      return isFeed(shape);
    case "chart":
      return isChart(shape);
    case "directory":
      return !isFeed(shape) && isDirectory(def, shape);
    case "lookup":
      return isLookup(def, shape);
    case "gallery":
      return shape.title !== undefined && shape.image !== undefined && isListed(shape.image);
    case "timeline":
      return shape.start !== undefined && shape.end !== undefined;
    case "calendar":
      return shape.start !== undefined && !isChart(shape) && !isFeed(shape);
    case "board":
      return boardFields(def).length > 0;
    case "settings":
      return def.operations.update;
    case "table":
      return true;
  }
}

function hasAssignee(def: ResourceDef): boolean {
  return def.fields.some(
    (field) =>
      field.type === "relation" &&
      field.relation?.kind === "belongsTo" &&
      isAssigneeName(field.name),
  );
}

function isLedger(shape: DataShape): boolean {
  return shape.body === undefined && shape.content.some((field) => field.type === "money");
}

function isTrackedAsset(shape: DataShape): boolean {
  return shape.title !== undefined && shape.status !== undefined;
}

export function listArchetypes(
  def: ResourceDef,
  find: FindResource,
  configured?: string,
): readonly ListArchetype[] {
  const listed = shapedArchetypes(def, find);
  return configured === "settings" && def.operations.update ? ["settings", ...listed] : listed;
}

function shapedArchetypes(def: ResourceDef, find: FindResource): readonly ListArchetype[] {
  const shape = dataShape(def, find);
  const natural = NATURAL.filter((archetype) => fits(def, shape, archetype));
  const board = fits(def, shape, "board") && !natural.includes("feed");
  const leads: Readonly<Partial<Record<ListArchetype, boolean>>> = {
    feed: natural.includes("feed") && !isLedger(shape),
    board: board && hasAssignee(def),
    map: natural.includes("map") && isTrackedAsset(shape),
  };
  const lead = LEADS.find((archetype) => leads[archetype] ?? natural.includes(archetype));
  const alternatives: readonly ListArchetype[] = [...natural, ...(board ? ["board" as const] : [])];
  const others = alternatives.filter((archetype) => archetype !== lead);
  const shown = others.includes("lookup")
    ? others.filter((archetype) => archetype === "lookup")
    : others;
  return lead === undefined ? ["table", ...shown] : [lead, "table", ...shown];
}

function isArchetype(value: string | undefined): value is ListArchetype {
  return LIST_ARCHETYPES.some((archetype) => archetype === value);
}

export function pickArchetype(
  def: ResourceDef,
  find: FindResource,
  choice: ArchetypeChoice = {},
): ListArchetype {
  const available = listArchetypes(def, find, choice.configured);
  const wanted = [choice.wanted, choice.configured].find(
    (value) => isArchetype(value) && available.includes(value),
  );
  return isArchetype(wanted) ? wanted : (available[0] ?? "table");
}

function hasThread(def: ResourceDef, find: FindResource): boolean {
  return (def.relations ?? []).some((relation) => {
    const target = find(relation.resource);
    return relation.kind === "hasMany" && target !== undefined && isFeed(dataShape(target, find));
  });
}

function isRecordShape(value: string | undefined): value is RecordShape {
  return RECORD_SHAPES.some((shape) => shape === value);
}

export function recordShape(
  def: ResourceDef,
  find: FindResource,
  configured?: string,
): RecordShape {
  if (isRecordShape(configured)) return configured;
  const shape = dataShape(def, find);
  if (shape.latitude !== undefined && shape.longitude !== undefined) return "asset";
  if (personLike(def)) return "profile";
  if (
    shape.title !== undefined &&
    shape.description !== undefined &&
    (shape.status !== undefined || shape.person !== undefined) &&
    hasThread(def, find)
  )
    return "ticket";
  if (shape.title !== undefined && shape.image !== undefined && shape.description !== undefined)
    return "document";
  return "standard";
}

export interface RouteRelation {
  readonly relation: NonNullable<ResourceDef["relations"]>[number];
  readonly order: FieldDef;
}

export function routeRelation(def: ResourceDef, find: FindResource): RouteRelation | undefined {
  for (const relation of def.relations ?? []) {
    const target = relation.kind === "hasMany" ? find(relation.resource) : undefined;
    if (target === undefined) continue;
    const shape = dataShape(target, find);
    const order = target.fields.find(
      (field) => NUMBERS.has(field.type) && ORDINAL.test(snakeName(field.name)),
    );
    if (shape.latitude !== undefined && shape.longitude !== undefined && order !== undefined) {
      return { relation, order };
    }
  }
  return undefined;
}

export function contextField(def: ResourceDef, find: FindResource): FieldDef | undefined {
  const shape = dataShape(def, find);
  if (shape.title !== undefined || shape.time === undefined) return undefined;
  if (shape.body === undefined && shape.event === undefined) return undefined;
  return def.fields.find(
    (field) =>
      field !== shape.person &&
      field.type === "relation" &&
      field.relation?.kind === "belongsTo" &&
      relationResource(field) !== undefined &&
      relationResource(field) !== def.name,
  );
}

export function leadsWithEvent(def: ResourceDef, find: FindResource): boolean {
  return contextField(def, find) === undefined && listArchetypes(def, find)[0] === "feed";
}
