import type { AggregateBucket, FieldDef, ResourceDef } from "@admigo/core";
import { differenceInCalendarDays, parseISO, startOfISOWeek, subWeeks } from "date-fns";
import { eventField, isOnePerParent, mainMeasure, snakeName } from "@/entities/resource";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];

export type KeyTile =
  | {
      readonly kind: "count";
      readonly id: string;
      readonly relation: RelationDef;
      readonly time?: FieldDef;
    }
  | {
      readonly kind: "sum";
      readonly id: string;
      readonly relation: RelationDef;
      readonly field: FieldDef;
    }
  | {
      readonly kind: "latest";
      readonly id: string;
      readonly relation: RelationDef;
      readonly time: FieldDef;
      readonly planned: boolean;
    };

const PLANNED = /(^|_)(eta|scheduled|planned|expected|estimated|due)(_|$)/;

const MAX_TILES = 4;
const ISO_DAY_LENGTH = 10;
const DAYS_PER_WEEK = 7;
const MAX_RELATIONS = 3;

function filtersBy(child: ResourceDef, name: string): boolean {
  const key = child.fields.find((field) => field.name === name);
  return key !== undefined && (key.filterOps === undefined || key.filterOps.includes("eq"));
}

export function keyTiles(
  def: ResourceDef,
  children: (name: string) => ResourceDef | undefined,
): readonly KeyTile[] {
  const relations = (def.relations ?? [])
    .filter((relation) => relation.kind === "hasMany" && relation.resource !== def.name)
    .flatMap((relation) => {
      const child = children(relation.resource);
      return child?.operations.list === true &&
        !isOnePerParent(child) &&
        filtersBy(child, relation.foreignKey)
        ? [{ relation, child }]
        : [];
    })
    .slice(0, MAX_RELATIONS);
  const [first] = relations;
  if (first === undefined) return [];
  const counts: KeyTile[] = relations.flatMap(({ relation, child }): KeyTile[] => {
    const time = eventField(child);
    return time === undefined
      ? []
      : [{ kind: "count", id: `count:${relation.name}`, relation, time }];
  });
  const measure = mainMeasure(first.child);
  const sum: KeyTile[] =
    measure?.fn === "sum" && measure.field.type === "money"
      ? [
          {
            kind: "sum",
            id: `sum:${first.relation.name}`,
            relation: first.relation,
            field: measure.field,
          },
        ]
      : [];
  const time = eventField(first.child);
  const latest: KeyTile[] =
    time === undefined || time.sortable === false
      ? []
      : [
          {
            kind: "latest",
            id: `latest:${first.relation.name}`,
            relation: first.relation,
            time,
            planned: PLANNED.test(snakeName(time.name)),
          },
        ];
  const [lead, ...rest] = counts;
  return [lead, ...sum, ...latest, ...rest]
    .filter((tile): tile is KeyTile => tile !== undefined)
    .slice(0, MAX_TILES);
}

export function weeklyCounts(
  buckets: readonly AggregateBucket[],
  today: Date,
  weeks: number,
): readonly number[] {
  const first = subWeeks(startOfISOWeek(today), weeks - 1);
  const totals = Array.from({ length: weeks }, () => 0);
  for (const bucket of buckets) {
    if (bucket.key === null) continue;
    const day = parseISO(bucket.key.slice(0, ISO_DAY_LENGTH));
    const index = Math.floor(differenceInCalendarDays(day, first) / DAYS_PER_WEEK);
    if (index >= 0 && index < weeks) totals[index] = (totals[index] ?? 0) + bucket.value;
  }
  return totals;
}
