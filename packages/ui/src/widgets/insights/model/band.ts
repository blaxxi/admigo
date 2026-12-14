import type { FieldDef, ResourceDef } from "@admigo/core";
import { cloneDeepWith, omit } from "es-toolkit";
import {
  breakdownField,
  dueField,
  eventField,
  imageField,
  isPerson,
  mainMeasure,
  negativeMoney,
  snakeName,
  terminalValues,
} from "@/entities/resource";
import type { StatusLookup } from "@/entities/resource";
import type {
  BandMetric,
  MetaTone,
  MetricFilter,
  MetricLine,
  MetricPolarity,
  MetricZero,
} from "@/shared/config";

type Filter = MetricFilter;
type Rule = NonNullable<FieldDef["visibleWhen"]>;
type Choice = NonNullable<FieldDef["enumValues"]>[number];

export interface BreakdownCount {
  readonly key: string | null;
  readonly count: number;
}

export const BREAKDOWN_GROUPS = 12;

export function breakdownGroups(
  field: FieldDef,
  counts: readonly BreakdownCount[],
): readonly { readonly value: Choice; readonly count: number }[] {
  if (field.enumValues !== undefined)
    return field.enumValues.flatMap((value) => {
      const count = counts.find((item) => item.key === String(value))?.count ?? 0;
      return count === 0 ? [] : [{ value, count }];
    });
  return counts
    .flatMap(({ key, count }) =>
      key === null || key === "" || count === 0 ? [] : [{ value: key, count }],
    )
    .sort((a, b) => b.count - a.count)
    .slice(0, BREAKDOWN_GROUPS);
}
type FilterOp = Filter["op"];

export type BandTile =
  | {
      readonly kind: "count";
      readonly id: string;
      readonly label?: string;
      readonly time?: FieldDef;
      readonly line?: MetricLine;
    }
  | {
      readonly kind: "breakdown";
      readonly id: string;
      readonly field: FieldDef;
      readonly label?: string;
      readonly line?: MetricLine;
    }
  | {
      readonly kind: "value";
      readonly id: string;
      readonly fn: "sum" | "average";
      readonly field: FieldDef;
      readonly time?: FieldDef;
      readonly polarity: MetricPolarity;
      readonly own?: MetricPolarity;
      readonly name?: string;
      readonly label?: string;
      readonly line?: MetricLine;
    }
  | {
      readonly kind: "filter";
      readonly id: string;
      readonly reason: "overdue" | "attention" | "noImage" | "custom";
      readonly filters: readonly Filter[];
      readonly where?: Rule;
      readonly hint?: string;
      readonly counts?: Readonly<Record<string, Rule>>;
      readonly polarity: MetricPolarity;
      readonly own?: MetricPolarity;
      readonly name?: string;
      readonly label?: string;
      readonly zero?: MetricZero;
      readonly line?: MetricLine;
      readonly tone?: MetaTone;
    };

export interface CustomTile {
  readonly kind: "custom";
  readonly id: string;
  readonly label: string;
  readonly render: Extract<BandMetric, { kind: "custom" }>["render"];
}

export interface MetaTile {
  readonly kind: "meta";
  readonly id: string;
  readonly label: string;
  readonly value: Extract<BandMetric, { kind: "meta" }>["value"];
  readonly hint?: Extract<BandMetric, { kind: "meta" }>["hint"];
  readonly tone?: Extract<BandMetric, { kind: "meta" }>["tone"];
  readonly line?: MetricLine;
}

export type BandEntry = BandTile | CustomTile | MetaTile;

export interface BandContext {
  readonly statuses: StatusLookup;
  readonly today: string;
  readonly attention?: { readonly label: string; readonly filters: readonly Filter[] };
  readonly enumLabel?: (field: FieldDef, value: Choice) => string;
}

const MAX_TILES = 4;

function supports(field: FieldDef, op: FilterOp): boolean {
  return field.filterOps?.includes(op) === true;
}

function overdueTile(def: ResourceDef, context: BandContext): BandTile | undefined {
  const due = dueField(def);
  const status = breakdownField(def, context.statuses);
  if (due === undefined || status === undefined) return undefined;
  const terminal = terminalValues(status);
  const open = (status.enumValues ?? []).filter((value) => !terminal.includes(value));
  if (terminal.length === 0 || open.length === 0) return undefined;
  if (!supports(due, "lt") || !supports(status, "in")) return undefined;
  return {
    kind: "filter",
    id: `overdue:${due.name}`,
    reason: "overdue",
    filters: [
      { field: due.name, op: "lt", value: context.today },
      { field: status.name, op: "in", value: open },
    ],
    polarity: "down-good",
  };
}

function attentionTile(context: BandContext): BandTile | undefined {
  if (context.attention === undefined) return undefined;
  return {
    kind: "filter",
    id: "attention",
    reason: "attention",
    filters: context.attention.filters,
    polarity: "down-good",
    label: context.attention.label,
  };
}

function refundTile(def: ResourceDef): BandTile | undefined {
  const field = negativeMoney(def);
  if (field === undefined) return undefined;
  const time = eventField(def);
  return {
    kind: "value",
    id: `sum:${field.name}`,
    fn: "sum",
    field,
    polarity: "down-good",
    ...(time === undefined ? {} : { time }),
  };
}

function imageTile(def: ResourceDef): BandTile | undefined {
  const field = imageField(def);
  if (field === undefined || !field.nullable || !supports(field, "isNull")) return undefined;
  return {
    kind: "filter",
    id: `noImage:${field.name}`,
    reason: "noImage",
    filters: [{ field: field.name, op: "isNull", value: true }],
    polarity: "down-good",
  };
}

function domainTile(def: ResourceDef, context: BandContext): BandTile | undefined {
  return overdueTile(def, context) ?? attentionTile(context) ?? refundTile(def) ?? imageTile(def);
}

export function deriveBand(def: ResourceDef, context: BandContext): readonly BandTile[] {
  const created = eventField(def);
  const breakdown = breakdownField(def, context.statuses);
  const measure = mainMeasure(def);
  const event = eventField(def);
  const tiles: BandTile[] = [
    { kind: "count", id: "count", ...(created === undefined ? {} : { time: created }) },
  ];
  if (breakdown !== undefined) {
    tiles.push({ kind: "breakdown", id: `breakdown:${breakdown.name}`, field: breakdown });
  }
  if (measure !== undefined) {
    const timed = measure.fn === "sum" && !measure.windowed ? event : undefined;
    tiles.push({
      kind: "value",
      id: `${measure.fn}:${measure.field.name}`,
      fn: measure.fn,
      field: measure.field,
      polarity: measure.fn === "sum" ? "up-good" : "neutral",
      ...(timed === undefined ? {} : { time: timed }),
    });
  }
  const domain = domainTile(def, context);
  if (domain !== undefined && !tiles.some((tile) => tile.id === domain.id)) tiles.push(domain);
  return tiles.slice(0, MAX_TILES);
}

function invalid(def: ResourceDef, message: string): Error {
  return new Error(`Metrics config for "${def.name}": ${message}`);
}

function fieldOf(def: ResourceDef, name: string): FieldDef {
  const field = def.fields.find((candidate) => candidate.name === name);
  if (field === undefined) throw invalid(def, `there is no field "${name}".`);
  return field;
}

function optionalTime(def: ResourceDef, name: string | undefined): FieldDef | undefined {
  return name === undefined ? undefined : fieldOf(def, name);
}

function labeled(label: string | undefined): { readonly label?: string } {
  return label === undefined ? {} : { label };
}

function lined(line: MetricLine | undefined): { readonly line?: MetricLine } {
  return line === undefined ? {} : { line };
}

function configuredTile(def: ResourceDef, metric: BandMetric, index: number): BandEntry {
  switch (metric.kind) {
    case "count": {
      const time = optionalTime(def, metric.time) ?? eventField(def);
      return {
        kind: "count",
        id: `count:${String(index)}`,
        ...labeled(metric.label),
        ...lined(metric.line),
        ...(time === undefined ? {} : { time }),
      };
    }
    case "breakdown":
      return {
        kind: "breakdown",
        id: `breakdown:${metric.field}`,
        field: fieldOf(def, metric.field),
        ...labeled(metric.label),
        ...lined(metric.line),
      };
    case "value": {
      const [fn, name = ""] = metric.metric.split(":");
      const field = fieldOf(def, name);
      const time = optionalTime(def, metric.time) ?? (fn === "sum" ? eventField(def) : undefined);
      return {
        kind: "value",
        id: `${metric.metric}:${String(index)}`,
        fn: fn === "average" ? "average" : "sum",
        field,
        polarity: metric.polarity ?? (fn === "average" ? "neutral" : "up-good"),
        ...(metric.polarity === undefined ? {} : { own: metric.polarity }),
        ...(metric.name === undefined ? {} : { name: metric.name }),
        ...labeled(metric.label),
        ...lined(metric.line),
        ...(time === undefined ? {} : { time }),
      };
    }
    case "filter":
      for (const filter of metric.filters) fieldOf(def, filter.field);
      return {
        kind: "filter",
        id: `filter:${String(index)}`,
        reason: "custom",
        filters: metric.filters,
        ...(metric.where === undefined ? {} : { where: metric.where }),
        ...(metric.hint === undefined ? {} : { hint: metric.hint }),
        ...(metric.counts === undefined ? {} : { counts: metric.counts }),
        polarity: metric.polarity ?? "neutral",
        ...(metric.polarity === undefined ? {} : { own: metric.polarity }),
        ...(metric.name === undefined ? {} : { name: metric.name }),
        ...(metric.zero === undefined ? {} : { zero: metric.zero }),
        ...lined(metric.line),
        ...(metric.tone === undefined ? {} : { tone: metric.tone }),
        label: metric.label,
      };
    case "meta":
      return {
        kind: "meta",
        id: `meta:${String(index)}`,
        label: metric.label,
        value: metric.value,
        ...(metric.hint === undefined ? {} : { hint: metric.hint }),
        ...(metric.tone === undefined ? {} : { tone: metric.tone }),
        ...lined(metric.line),
      };
    case "custom":
      return {
        kind: "custom",
        id: `custom:${String(index)}`,
        label: metric.label,
        render: metric.render,
      };
    default: {
      const never: never = metric;
      return never;
    }
  }
}

const QUIET_NAME =
  /(^|_)(comments?|activit(y|ies)|logs?|events?|incidents?|alerts?|audits?|histor(y|ies)|messages?|notes?|notifications?|telemetry|tags?|labels?|categor(y|ies)|plans?|members?|memberships?|people|profiles?|users?|invitations?|api_?keys?|keys?|tokens?|sessions?|settings?)$/i;
const MIN_INSIGHTS = 2;

function decides(def: ResourceDef, tiles: readonly BandTile[]): boolean {
  if (isPerson(def) || QUIET_NAME.test(snakeName(def.name))) return false;
  return tiles.filter((tile) => tile.kind !== "count").length >= MIN_INSIGHTS;
}

export function bandTiles(
  def: ResourceDef,
  configured: readonly BandMetric[] | boolean | undefined,
  context: BandContext,
): readonly BandEntry[] {
  if (configured === false) return [];
  if (configured === true) return deriveBand(def, context);
  if (configured === undefined) {
    const derived = deriveBand(def, context);
    return decides(def, derived) ? derived : [];
  }
  return configured.flatMap((metric, index) =>
    metric.kind === "filter" && metric.each !== undefined
      ? repeated(def, metric, metric.each, context).map((own) => {
          const tile = configuredTile(def, own.metric, index);
          return { ...tile, id: `${tile.id}:${String(own.value)}` };
        })
      : [configuredTile(def, metric, index)],
  );
}

const VALUE = "{value}";
const LABEL = "{label}";

function repeated(
  def: ResourceDef,
  metric: Extract<BandMetric, { kind: "filter" }>,
  each: string,
  context: BandContext,
): readonly { readonly value: Choice; readonly metric: BandMetric }[] {
  const field = fieldOf(def, each);
  if (field.enumValues === undefined || field.enumValues.length === 0)
    throw invalid(def, `"${each}" has no enum values to repeat a tile over.`);
  const template = omit(metric, ["each"]);
  return field.enumValues.map((value) => {
    const label =
      context.enumLabel?.(field, value) ?? field.enumLabels?.[String(value)] ?? String(value);
    const filled: BandMetric = cloneDeepWith(template, (own: unknown) => {
      if (typeof own !== "string") return undefined;
      if (own === VALUE) return value;
      return own.replaceAll(VALUE, String(value)).replaceAll(LABEL, label);
    });
    return { value, metric: filled };
  });
}
