import { nameWords } from "@admigo/core/primitives";
import type { FieldDef, ResourceDef } from "@admigo/core";
import { titleField } from "./presentation";

export interface UsagePair {
  readonly count: string;
  readonly cap: string;
}

export type StatusShape =
  | { readonly kind: "facts"; readonly label: string; readonly value: string }
  | {
      readonly kind: "monitor";
      readonly title: string;
      readonly state?: string;
      readonly usage: readonly UsagePair[];
      readonly counters: readonly string[];
      readonly error?: string;
      readonly times: readonly string[];
      readonly details: readonly string[];
    }
  | {
      readonly kind: "tiles";
      readonly labels: readonly string[];
      readonly value?: string;
      readonly rest: readonly string[];
    };

const LABEL_NAMES: ReadonlySet<string> = new Set(["label", "name", "key", "metric", "title"]);
const VALUE_NAMES: ReadonlySet<string> = new Set(["value", "count", "amount", "total", "number"]);
const STATE_NAMES: ReadonlySet<string> = new Set(["state", "status", "health"]);
const CAP_WORDS: ReadonlySet<string> = new Set(["cap", "limit", "quota", "max", "maximum"]);
const PERIOD_WORDS: ReadonlySet<string> = new Set(["today", "daily", "day", "hourly", "hour"]);
const ERROR_WORDS: ReadonlySet<string> = new Set(["error", "failure", "reason"]);
const NUMERIC: ReadonlySet<FieldDef["type"]> = new Set(["integer", "number", "money"]);
const TEXTUAL: ReadonlySet<FieldDef["type"]> = new Set(["string", "text", "enum", "boolean"]);
const TEMPORAL: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);
const COUNT = String.raw`(\d{1,3}(?:[, ]\d{3})+|\d+)`;
const OF_TOTAL = new RegExp(String.raw`^${COUNT} of ${COUNT}(?: \([^()]*\))?$`, "i");
const SEPARATORS = /[, ]/g;
const LONGEST_SHARE = 64;

function ownFields(def: ResourceDef): readonly FieldDef[] {
  return def.fields.filter(
    (field) =>
      field.name !== def.idField &&
      !(def.key ?? []).includes(field.name) &&
      field.writeOnly !== true &&
      field.absentFrom?.includes("list") !== true,
  );
}

function words(field: FieldDef): readonly string[] {
  return nameWords(field.name);
}

function isCap(field: FieldDef): boolean {
  return NUMERIC.has(field.type) && words(field).some((word) => CAP_WORDS.has(word));
}

function counterFor(cap: FieldDef, counters: readonly FieldDef[]): FieldDef | undefined {
  const stems = words(cap).filter((word) => !CAP_WORDS.has(word) && !PERIOD_WORDS.has(word));
  const periodic = words(cap).some((word) => PERIOD_WORDS.has(word));
  return (
    counters.find((field) => words(field).some((word) => stems.includes(word))) ??
    (periodic
      ? counters.find((field) => words(field).some((word) => PERIOD_WORDS.has(word)))
      : undefined) ??
    (counters.length === 1 ? counters[0] : undefined)
  );
}

function usagePairs(fields: readonly FieldDef[]): readonly UsagePair[] {
  const counters = fields.filter((field) => NUMERIC.has(field.type) && !isCap(field));
  const taken = new Set<string>();
  return fields.filter(isCap).flatMap((cap): readonly UsagePair[] => {
    const count = counterFor(
      cap,
      counters.filter((field) => !taken.has(field.name)),
    );
    if (count === undefined) return [];
    taken.add(count.name);
    return [{ count: count.name, cap: cap.name }];
  });
}

function keyValue(fields: readonly FieldDef[]): StatusShape | undefined {
  if (fields.length !== 2) return undefined;
  const label = fields.find((field) => LABEL_NAMES.has(field.name.toLowerCase()));
  const value = fields.find(
    (field) => field !== label && VALUE_NAMES.has(field.name.toLowerCase()),
  );
  return label === undefined || value === undefined
    ? undefined
    : { kind: "facts", label: label.name, value: value.name };
}

export function statusShape(def: ResourceDef): StatusShape {
  const fields = ownFields(def);
  const facts = keyValue(fields);
  if (facts !== undefined) return facts;
  const title = titleField(def);
  if (title === undefined || !fields.includes(title)) {
    const numbers = fields.filter((field) => NUMERIC.has(field.type));
    const [value, ...rest] = numbers;
    return {
      kind: "tiles",
      labels: fields.filter((field) => TEXTUAL.has(field.type)).map((field) => field.name),
      ...(value === undefined ? {} : { value: value.name }),
      rest: rest.map((field) => field.name),
    };
  }
  const state = fields.find(
    (field) => field.type === "enum" && STATE_NAMES.has(field.name.toLowerCase()),
  );
  const usage = usagePairs(fields);
  const paired = new Set(usage.flatMap((pair) => [pair.count, pair.cap]));
  const error = fields.find(
    (field) => TEXTUAL.has(field.type) && words(field).some((word) => ERROR_WORDS.has(word)),
  );
  const used = new Set([title.name, state?.name, error?.name, ...paired]);
  return {
    kind: "monitor",
    title: title.name,
    ...(state === undefined ? {} : { state: state.name }),
    usage,
    counters: fields
      .filter((field) => NUMERIC.has(field.type) && !used.has(field.name))
      .map((field) => field.name),
    ...(error === undefined ? {} : { error: error.name }),
    times: fields.filter((field) => TEMPORAL.has(field.type)).map((field) => field.name),
    details: fields
      .filter((field) => TEXTUAL.has(field.type) && !used.has(field.name))
      .map((field) => field.name),
  };
}

export function ofTotal(
  text: string,
): { readonly value: number; readonly total: number } | undefined {
  const trimmed = text.trim();
  if (trimmed.length > LONGEST_SHARE) return undefined;
  const match = OF_TOTAL.exec(trimmed);
  if (match === null) return undefined;
  const value = Number((match[1] ?? "").replace(SEPARATORS, ""));
  const total = Number((match[2] ?? "").replace(SEPARATORS, ""));
  return Number.isFinite(value) && Number.isFinite(total) && total > 0
    ? { value, total }
    : undefined;
}

export function captioned(
  text: string,
): { readonly text: string; readonly caption: string } | undefined {
  const trimmed = text.trim();
  if (!trimmed.endsWith(")")) return undefined;
  const open = trimmed.lastIndexOf("(");
  const head = trimmed.slice(0, Math.max(open, 0)).trim();
  const caption = trimmed.slice(open + 1, -1).trim();
  return open < 0 || head === "" || caption === "" || caption.includes(")")
    ? undefined
    : { text: head, caption };
}

const STATUS_ROLES: ReadonlySet<string> = new Set(["monitor", "stats"]);
export const STATUS_PATH = "/status";

export function isStatusResource(def: ResourceDef): boolean {
  return def.role !== undefined && STATUS_ROLES.has(def.role);
}

export function hasStatusPage(defs: readonly ResourceDef[], taken: readonly string[]): boolean {
  return (
    defs.some(isStatusResource) &&
    !taken.includes(STATUS_PATH) &&
    !defs.some((def) => `/${def.name}` === STATUS_PATH)
  );
}
