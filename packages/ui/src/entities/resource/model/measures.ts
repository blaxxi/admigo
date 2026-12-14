import type { FieldDef, ResourceDef } from "@admigo/core";

type EnumValue = NonNullable<FieldDef["enumValues"]>[number];
import { relationResource } from "./presentation";

export interface StatusLookup {
  readonly has: (resource: string, field: string) => boolean;
}

const STATUS_NAME = /^(status|state|stage|phase)$/;
const CREATED_NAME = /^created(_at|_on)?$/;
const UPDATED_NAME = /^(updated|modified)(_at|_on)?$/;
const DUE_NAME =
  /(^|_)(due|deadline|expires?|expiry)(_|$)|(^|_)(scheduled_end|ends?_(at|on|date))$/;
const NEGATIVE_NAME = /refund|cancel|chargeback|return|reject|fail|declin|void|discount/;
const UNIT_PRICE_NAME = /price|rate|fee|cost|salary|wage/;
const QUANTITY_NAME =
  /estimate|points|quantity|qty|units|hours|minutes|duration|distance|seats|stock/;
const NOT_A_MEASURE =
  /(^|_)(id|lat|latitude|lng|lon|long|longitude|position|sequence|order|rank|sort|year|version|zip|code)$/;
const WINDOW_NAME =
  /(\d+_?(h|hrs?|hours?|d|days?|w|wk|weeks?|mo|months?|y|yrs?|years?)|(^|_)(today|yesterday|hourly|daily|weekly|monthly|yearly))$/;
const IMAGE_NAME =
  /^(image|image_url|thumbnail|photo|photo_url|picture|cover|cover_url|avatar|avatar_url|logo|logo_url)$/;
const TERMINAL_VALUE =
  /^(done|closed|complete|completed|cancel+ed|archived|resolved|delivered|rejected|failed|refunded|shipped|won|lost|expired)$/i;
const MAX_BREAKDOWN = 8;
const MIN_BREAKDOWN = 2;
const TIME_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);
const NUMBER_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["integer", "number", "money"]);

export function snakeName(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
}

function readable(field: FieldDef): boolean {
  return field.writeOnly !== true;
}

function isTime(field: FieldDef): boolean {
  return TIME_TYPES.has(field.type) && readable(field);
}

export function isDueField(field: FieldDef): boolean {
  return isTime(field) && DUE_NAME.test(snakeName(field.name));
}

export function createdField(def: ResourceDef): FieldDef | undefined {
  return def.fields.find((field) => isTime(field) && CREATED_NAME.test(snakeName(field.name)));
}

export function eventField(def: ResourceDef): FieldDef | undefined {
  const candidates = def.fields.filter(
    (field) => isTime(field) && !isDueField(field) && !UPDATED_NAME.test(snakeName(field.name)),
  );
  return (
    candidates.find((field) => field.type === "date") ??
    createdField(def) ??
    candidates.find((field) => field.type === "datetime")
  );
}

export function dueField(def: ResourceDef): FieldDef | undefined {
  return def.fields.find(isDueField);
}

export function statusField(def: ResourceDef, statuses: StatusLookup): FieldDef | undefined {
  return (
    def.fields.find((field) => statuses.has(def.name, field.name)) ??
    def.fields.find((field) => field.type === "enum" && STATUS_NAME.test(snakeName(field.name)))
  );
}

export function breakdownField(def: ResourceDef, statuses: StatusLookup): FieldDef | undefined {
  const status = statusField(def, statuses);
  if (status !== undefined) return status;
  return def.fields.find((field) => {
    const count = field.enumValues?.length ?? 0;
    return (
      field.type === "enum" && readable(field) && count >= MIN_BREAKDOWN && count <= MAX_BREAKDOWN
    );
  });
}

export function terminalValues(field: FieldDef): readonly EnumValue[] {
  return (field.enumValues ?? []).filter((value) => TERMINAL_VALUE.test(String(value)));
}

function isMeasure(def: ResourceDef, field: FieldDef): boolean {
  return (
    NUMBER_TYPES.has(field.type) &&
    readable(field) &&
    field.name !== def.idField &&
    field.relation === undefined &&
    relationResource(field) === undefined &&
    !NOT_A_MEASURE.test(snakeName(field.name))
  );
}

export function moneyFields(def: ResourceDef): readonly FieldDef[] {
  return def.fields.filter((field) => field.type === "money" && isMeasure(def, field));
}

export function isNegativeValue(value: EnumValue): boolean {
  return NEGATIVE_NAME.test(snakeName(String(value)));
}

export function isNegativeMeasure(field: FieldDef): boolean {
  return NEGATIVE_NAME.test(snakeName(field.name));
}

export interface Measure {
  readonly field: FieldDef;
  readonly fn: "sum" | "average";
  readonly windowed: boolean;
}

export function isWindowed(field: FieldDef): boolean {
  return WINDOW_NAME.test(snakeName(field.name));
}

export function mainMeasure(def: ResourceDef): Measure | undefined {
  const measures = def.fields.filter((field) => isMeasure(def, field) && !isNegativeMeasure(field));
  const field =
    measures.find((candidate) => candidate.type === "money") ??
    measures.find((candidate) => QUANTITY_NAME.test(snakeName(candidate.name))) ??
    measures[0];
  if (field === undefined) return undefined;
  const name = snakeName(field.name);
  const windowed = isWindowed(field);
  const summed =
    windowed || (field.type === "money" ? !UNIT_PRICE_NAME.test(name) : QUANTITY_NAME.test(name));
  return { field, fn: summed ? "sum" : "average", windowed };
}

export function negativeMoney(def: ResourceDef): FieldDef | undefined {
  return def.fields.find(
    (field) => field.type === "money" && isMeasure(def, field) && isNegativeMeasure(field),
  );
}

export function imageField(def: ResourceDef): FieldDef | undefined {
  return def.fields.find(
    (field) =>
      readable(field) &&
      (field.type === "image" ||
        ((field.type === "string" || field.type === "url") &&
          IMAGE_NAME.test(snakeName(field.name)))),
  );
}
