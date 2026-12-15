import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Query } from "@admigo/core";
import { TZDate } from "@date-fns/tz";
import { useQuery } from "@tanstack/react-query";
import { addWeeks, format as formatDate, startOfISOWeek, subWeeks } from "date-fns";
import { cn } from "cn";
import { useMemo } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { get } from "es-toolkit/compat";
import { upperFirst } from "es-toolkit/string";
import {
  useRecord,
  useRelationParents,
  Cell as FieldCell,
  aggregateQuery,
  boundable,
  countQuery,
  EmptyCell,
  isNegativeValue,
  listQuery,
  moneyOf,
  useRecordRelations,
  useRelationNames,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { recordSettings, useSettings } from "@/shared/config";
import type { RecordNumberSetting } from "@/shared/config";
import { inlineLabel, useFormat, useLabel } from "@/shared/i18n";
import { useMinute } from "@/shared/lib";
import { keyTiles, weeklyCounts } from "../model/key-numbers";
import type { KeyTile } from "../model/key-numbers";
import { nestedField, withPaths } from "../model/nested";
import { useLinkedPaths } from "../model/use-linked-paths";
import { useRelationCounts } from "../model/use-relation-counts";
import type { RelationCount } from "../model/use-relation-counts";
import { SparklineCanvas } from "@/shared/ui/chart";
import { TileLabel, TileMeta, TilePending, TileValue } from "@/shared/ui/data";

export interface KeyNumbersProps {
  readonly resource: string;
  readonly id: string | number;
}

const WEEKS = 12;
const SPARK_HEIGHT = 24;
const ISO_DATE = "yyyy-MM-dd";
const ROW_FROM: Readonly<Record<number, string>> = {
  1: "flex",
  2: "@sm/keys:flex @sm/keys:divide-x @sm/keys:*:px-4 @sm/keys:*:first:ps-0",
  3: "@xl/keys:flex @xl/keys:divide-x @xl/keys:*:px-4 @xl/keys:*:first:ps-0",
  4: "@3xl/keys:flex @3xl/keys:divide-x @3xl/keys:*:px-4 @3xl/keys:*:first:ps-0",
};
const KEYS = "@container/keys -mt-3";
const ONE = { kind: "offset", page: 1, perPage: 1 } as const;
const MOST = 4;

function endedNegative(def: AdminResource["def"], record: Readonly<Record<string, unknown>>) {
  return def.fields.some((field) => {
    const value = record[field.name];
    return (
      field.type === "enum" &&
      (typeof value === "string" || typeof value === "number") &&
      isNegativeValue(value)
    );
  });
}

function scoped(tile: KeyTile, id: string | number): Query {
  return {
    filters: [{ field: tile.relation.foreignKey, op: "eq", value: id }],
    sort: [],
    page: ONE,
  };
}

function Cell({ children }: { readonly children: ReactElement | readonly ReactElement[] }) {
  return (
    <div data-slot="key-number" className="flex min-w-0 flex-1 flex-col justify-center gap-2 py-3">
      {children}
    </div>
  );
}

function recentWeeks(
  child: AdminResource,
  time: FieldDef | undefined,
  today: Date,
): Query["filters"] {
  if (time?.type !== "datetime" || !boundable(child, time)) return [];
  const thisWeek = startOfISOWeek(today);
  return [
    { field: time.name, op: "gte", value: subWeeks(thisWeek, WEEKS - 1).toISOString() },
    { field: time.name, op: "lt", value: addWeeks(thisWeek, 1).toISOString() },
  ];
}

function CountTile({
  child,
  tile,
  id,
  name,
}: {
  readonly child: AdminResource;
  readonly tile: Extract<KeyTile, { kind: "count" }>;
  readonly id: string | number;
  readonly name: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const { timeZone } = useFormat();
  const today = new TZDate(useMinute(), timeZone);
  const query = scoped(tile, id);
  const trended = tile.time !== undefined && child.capabilities().aggregate === "native";
  const count = useQuery({ ...countQuery(child, query), retry: false, enabled: trended });
  const series = useQuery({
    ...aggregateQuery(
      child,
      {
        metric: { fn: "count" },
        groupBy: { field: tile.time?.name ?? "", bucket: "day" },
        filters: [...query.filters, ...recentWeeks(child, tile.time, today)],
      },
      timeZone,
    ),
    enabled: trended,
    retry: false,
  });
  if (!trended || count.error !== null || count.data === 0 || series.isError) return null;
  const weeks = series.data === undefined ? undefined : weeklyCounts(series.data, today, WEEKS);
  const recent = weeks?.reduce((sum, value) => sum + value, 0);
  return (
    <Cell>
      <TileLabel text={name} />
      {count.data === undefined ? (
        <TilePending />
      ) : (
        <span className="flex items-end justify-between gap-3">
          <span className="flex min-w-0 flex-col gap-2">
            <TileValue value={count.data} kind="number" />
            <TileMeta>
              {recent === undefined
                ? t(($) => $.keyNumbers.countAll)
                : t(($) => $.keyNumbers.countMeta, { count: recent, weeks: WEEKS })}
            </TileMeta>
          </span>
          {weeks === undefined ? null : (
            <SparklineCanvas
              kind="bar"
              highlight="last"
              data={weeks.map((value, index) => ({
                week: formatDate(
                  startOfISOWeek(subWeeks(today, weeks.length - 1 - index)),
                  ISO_DATE,
                ),
                value,
              }))}
              x="week"
              bucket="week"
              height={SPARK_HEIGHT}
              className="w-16 shrink-0"
              label={t(($) => $.keyNumbers.trend, { relation: name, weeks: WEEKS })}
            />
          )}
        </span>
      )}
    </Cell>
  );
}

function SumTile({
  child,
  tile,
  id,
  name,
}: {
  readonly child: AdminResource;
  readonly tile: Extract<KeyTile, { kind: "sum" }>;
  readonly id: string | number;
  readonly name: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const query = scoped(tile, id);
  const sum = useQuery({
    ...aggregateQuery(child, {
      metric: { fn: "sum", field: tile.field.name },
      filters: query.filters,
    }),
    retry: false,
  });
  if (sum.error !== null) return null;
  if (sum.data !== undefined && (sum.data[0]?.value ?? 0) === 0) return null;
  const field = label.field(child.def, tile.field);
  return (
    <Cell>
      <TileLabel text={t(($) => $.keyNumbers.sum, { field, relation: name.toLocaleLowerCase() })} />
      {sum.data === undefined ? (
        <TilePending />
      ) : (
        <span className="flex flex-col gap-2">
          <TileValue
            value={Number(
              moneyOf(tile.field, { [tile.field.name]: sum.data[0]?.value ?? 0 }, format.currency)
                ?.amount ?? 0,
            )}
            kind="money"
          />
          <TileMeta>
            {t(($) => $.keyNumbers.sumMeta, { relation: name.toLocaleLowerCase() })}
          </TileMeta>
        </span>
      )}
    </Cell>
  );
}

function LatestTile({
  child,
  tile,
  id,
  stopped,
}: {
  readonly child: AdminResource;
  readonly tile: Extract<KeyTile, { kind: "latest" }>;
  readonly id: string | number;
  readonly stopped: boolean;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const formatter = useFormat();
  const query: Query = { ...scoped(tile, id), sort: [{ field: tile.time.name, dir: "desc" }] };
  const latest = useQuery({ ...listQuery(child, query), retry: false });
  const value = latest.data?.items[0]?.[tile.time.name];
  if (latest.error !== null || (latest.data !== undefined && typeof value !== "string"))
    return null;
  const item = label.resourceOneInline(child.def) ?? label.resourceInline(child.def);
  const field = inlineLabel(label.field(child.def, tile.time), formatter.locale);
  const date = (text: string) =>
    tile.time.type === "date" ? formatter.date(text) : formatter.dateTime(text);
  return (
    <Cell>
      <TileLabel
        text={
          tile.planned
            ? t(($) => $.keyNumbers.latestField, { item, field })
            : t(($) => $.keyNumbers.latest, { item })
        }
      />
      {typeof value === "string" ? (
        <span className="flex flex-col gap-2">
          <span className="block text-xl font-semibold text-text-strong truncate-cap">
            {stopped ? date(value) : upperFirst(formatter.relative(value))}
          </span>
          {stopped ? null : (
            <TileMeta>{t(($) => $.keyNumbers.latestMeta, { date: date(value) })}</TileMeta>
          )}
        </span>
      ) : (
        <TilePending />
      )}
    </Cell>
  );
}

function ChosenNumbers({
  resource,
  id,
  record,
  numbers,
  label,
}: {
  readonly resource: AdminResource;
  readonly id: string | number;
  readonly record: Readonly<Record<string, unknown>>;
  readonly numbers: readonly RecordNumberSetting[];
  readonly label: string;
}): ReactElement {
  const relations = useRecordRelations(resource.def);
  const wanted = numbers.flatMap((number) =>
    "relation" in number ? relations.filter((relation) => relation.name === number.relation) : [],
  );
  const counts = useRelationCounts(resource, String(id), wanted);
  return (
    <section data-slot="key-numbers" aria-label={label} className={KEYS}>
      <div
        className={cn(
          "grid grid-cols-2 gap-x-4 divide-border",
          ROW_FROM[Math.min(numbers.length, MOST)],
        )}
      >
        {numbers.map((number) => (
          <Cell key={number.label}>
            <TileLabel text={number.label} />
            {"relation" in number ? (
              <ChosenCount
                state={counts.find(({ relation }) => relation.name === number.relation)}
              />
            ) : (
              <ChosenValue def={resource.def} path={number.field} record={record} />
            )}
          </Cell>
        ))}
      </div>
    </section>
  );
}

function ChosenCount({ state }: { readonly state: RelationCount | undefined }): ReactElement {
  if (state === undefined || !state.settled) return <TilePending />;
  return state.count === undefined ? (
    <TileValue value={0} kind="number" />
  ) : (
    <TileValue value={state.count} kind="number" />
  );
}

function ChosenValue({
  def,
  path,
  record: own,
}: {
  readonly def: AdminResource["def"];
  readonly path: string;
  readonly record: Readonly<Record<string, unknown>>;
}): ReactElement {
  const admin = useAdmin();
  const field = nestedField(def, path, (name) => admin.findResource(name)?.def);
  const linked = useLinkedPaths(def, own, [path]);
  const record = { ...(field === undefined ? own : withPaths(own, [field])), ...linked };
  const value: unknown = field === undefined ? get(own, path) : record[field.name];
  if (typeof value === "number" && field?.type !== "money" && field?.type !== "enum") {
    return <TileValue value={value} kind="number" />;
  }
  return (
    <span className="-my-0.5 flex h-5 min-w-0 items-center text-base font-semibold text-text-strong">
      {field === undefined ? (
        typeof value === "string" ? (
          value
        ) : (
          <EmptyCell dash />
        )
      ) : (
        <FieldCell def={def} field={field} record={record} />
      )}
    </span>
  );
}

export function KeyNumbers({ resource: name, id }: KeyNumbersProps): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const resource = admin.findResource(name);
  if (resource === undefined) throw new Error(`KeyNumbers: there is no resource "${name}".`);
  const names = useRelationNames(resource.def);
  const { record } = useRecord(resource, String(id));
  const stopped = isRecord(record) && endedNegative(resource.def, record);
  const { records } = useSettings();
  const chosen = recordSettings(records, name).numbers;
  const tiles = useMemo(
    () => keyTiles(resource.def, (child) => admin.findResource(child)?.def),
    [admin, resource],
  );
  const parents = useRelationParents(
    resource,
    id,
    tiles.map((tile) => tile.relation),
  );
  const heading = t(($) => $.keyNumbers.label, { name: label.resourceOne(resource.def) ?? name });
  if (chosen !== undefined) {
    return chosen.length === 0 || !isRecord(record) ? null : (
      <ChosenNumbers resource={resource} id={id} record={record} numbers={chosen} label={heading} />
    );
  }
  if (tiles.length === 0) return null;
  return (
    <section
      data-slot="key-numbers"
      aria-label={heading}
      className={cn(KEYS, "has-[>div:empty]:hidden")}
    >
      <div className={cn("grid grid-cols-2 gap-x-4 divide-border", ROW_FROM[tiles.length])}>
        {tiles.map((tile, index) => {
          const child = admin.findResource(tile.relation.resource);
          const key = parents[index];
          if (child === undefined || key === undefined) return null;
          const relation = names.get(tile.relation.name) ?? tile.relation.label;
          switch (tile.kind) {
            case "count":
              return <CountTile key={tile.id} child={child} tile={tile} id={key} name={relation} />;
            case "sum":
              return <SumTile key={tile.id} child={child} tile={tile} id={key} name={relation} />;
            case "latest":
              return (
                <LatestTile key={tile.id} child={child} tile={tile} id={key} stopped={stopped} />
              );
            default: {
              const never: never = tile;
              return never;
            }
          }
        })}
      </div>
    </section>
  );
}
