import { relativeDate } from "@admigo/core";
import type { FieldDef } from "@admigo/core";

export interface DateRange {
  readonly start: FieldDef;
  readonly end: FieldDef;
}

export type RangePairs = readonly (readonly [string, string])[];

const ENDS: Readonly<Record<string, readonly string[]>> = {
  start: ["end", "finish"],
  starts: ["ends", "finishes"],
  started: ["ended", "finished"],
  begin: ["end"],
  begins: ["ends"],
  from: ["to", "until", "till", "through"],
  since: ["until"],
  open: ["close"],
  opens: ["closes"],
  opened: ["closed"],
  in: ["out"],
};
const WORDS = /[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])|[^A-Za-z0-9]+/g;
const DATED: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);

function cased(word: string, like: string): string {
  return like[0] === like[0]?.toUpperCase()
    ? `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`
    : word;
}

function partners(name: string): readonly string[] {
  const parts = name.match(WORDS) ?? [];
  return parts.flatMap((part, index) =>
    (ENDS[part.toLowerCase()] ?? []).map((end) =>
      parts.map((other, at) => (at === index ? cased(end, part) : other)).join(""),
    ),
  );
}

function detected(fields: readonly FieldDef[]): DateRange[] {
  const taken = new Set<string>();
  return fields.flatMap((start): DateRange[] => {
    if (!DATED.has(start.type) || taken.has(start.name)) return [];
    const end = partners(start.name)
      .map((name) => fields.find((field) => field.name === name && field.type === start.type))
      .find((field) => field !== undefined && !taken.has(field.name));
    if (end === undefined) return [];
    taken.add(start.name);
    taken.add(end.name);
    return [{ start, end }];
  });
}

function configured(fields: readonly FieldDef[], pairs: RangePairs): DateRange[] {
  return pairs.flatMap(([from, to]): DateRange[] => {
    const start = fields.find((field) => field.name === from);
    const end = fields.find((field) => field.name === to);
    return start === undefined ||
      end === undefined ||
      !DATED.has(start.type) ||
      start.type !== end.type
      ? []
      : [{ start, end }];
  });
}

export function dateRanges(fields: readonly FieldDef[], pairs?: RangePairs): readonly DateRange[] {
  return pairs === undefined ? detected(fields) : configured(fields, pairs);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function moment(value: unknown): number | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const time = new Date(DAY.test(value) ? `${value}T00:00:00Z` : value).getTime();
  return Number.isNaN(time) ? undefined : time;
}

export function rangeIssue(range: DateRange, values: Readonly<Record<string, unknown>>): boolean {
  const start = moment(values[range.start.name]);
  const end = moment(values[range.end.name]);
  return start !== undefined && end !== undefined && end < start;
}

export interface BoundIssue {
  readonly side: "min" | "max";
  readonly bound: string;
}

export interface DateBounds {
  readonly min?: string;
  readonly max?: string;
}

function resolved(bound: string | undefined): string | undefined {
  return bound === undefined ? undefined : (relativeDate(bound) ?? bound);
}

export function dateBounds(field: FieldDef): DateBounds {
  const min = resolved(field.constraints?.formatMinimum);
  const max = resolved(field.constraints?.formatMaximum);
  return { ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) };
}

export function boundIssue(field: FieldDef, value: unknown): BoundIssue | undefined {
  if (!DATED.has(field.type)) return undefined;
  const time = moment(value);
  if (time === undefined) return undefined;
  const { min, max } = dateBounds(field);
  const floor = moment(min);
  const ceiling = moment(max);
  if (min !== undefined && floor !== undefined && time < floor) return { side: "min", bound: min };
  if (max !== undefined && ceiling !== undefined && time > ceiling)
    return { side: "max", bound: max };
  return undefined;
}
