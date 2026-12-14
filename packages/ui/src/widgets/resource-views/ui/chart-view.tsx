import type { AdminResource, FieldDef, Query, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Cell, RelationCell, relationResource } from "@/entities/resource";
import { useFormat, useLabel } from "@/shared/i18n";
import { CHART_COLORS, ChartCanvas } from "@/shared/ui/chart";
import { fractionDigits, toNumber } from "@/shared/lib";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@/shared/ui/shadcn";
import { subjectField, subjectKey } from "../model/subject";
import { useQuickEdit } from "../model/use-quick-edit";
import { pickFields, useViewContext, useViewRows } from "../model/use-view";
import type { ResourceViewProps, Row, ViewContext } from "../model/use-view";
import { parseWhen } from "../model/schedule";
import { QuickField } from "./quick-field";
import { MoreRows, ViewFrame } from "./view-frame";
import { ReadTable } from "@/shared/ui/data";

export interface ChartViewProps extends ResourceViewProps {
  readonly fields?: readonly string[];
}

const COLORS = CHART_COLORS;
const PERIOD_KEY = "__period";
const DATE_KEY = "date";
const CHART_HEIGHT = "h-64";
const MAX_SERIES = COLORS.length;

function latestFirst(query: Query, period: FieldDef): Query {
  if (query.sort.length > 0 || period.sortable === false) return query;
  return { ...query, sort: [{ field: period.name, dir: "desc" }] };
}

function ChartSkeleton(): ReactElement {
  return (
    <div className="flex flex-col gap-3 p-(--gutter)">
      <Skeleton className="h-8 w-80" />
      <Skeleton className={cn("w-full", CHART_HEIGHT)} />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

function useSubjectRows(view: ViewContext, base: Query, readings: boolean) {
  const { def } = view;
  const subject = readings ? subjectField(def, (name) => view.find(name)?.def) : undefined;
  const scoped =
    subject === undefined ||
    view.query.filters.some((filter) => filter.field === subject.name && filter.op === "eq");
  const candidates = useViewRows(view.resource, base, 0, !scoped);
  const keys = [
    ...new Set(
      scoped || subject === undefined
        ? []
        : candidates.rows.map((row) => subjectKey(row[subject.name])).filter((key) => key !== ""),
    ),
  ];
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const key = picked ?? keys[0];
  const chosen = useViewRows(
    view.resource,
    scoped || subject === undefined || key === undefined
      ? base
      : { ...base, filters: [...base.filters, { field: subject.name, op: "eq", value: key }] },
    0,
    scoped || key !== undefined,
  );
  const rows = scoped || key !== undefined ? chosen : candidates;
  return { subject, scoped, keys, key, setPicked, rows };
}

function SubjectPicker({
  def,
  subject,
  target,
  keys,
  value: key,
  onPick,
}: {
  readonly def: ResourceDef;
  readonly subject: FieldDef;
  readonly target: AdminResource;
  readonly keys: readonly string[];
  readonly value: string;
  readonly onPick: (key: string) => void;
}): ReactElement {
  const label = useLabel();
  return (
    <div data-slot="chart-subject" className="flex items-center gap-2 text-sm">
      <span className="text-text-secondary">{label.field(def, subject)}</span>
      <Select
        value={key}
        items={keys.map((value) => ({ value, label: value }))}
        onValueChange={(next) => {
          if (typeof next === "string") onPick(next);
        }}
      >
        <SelectTrigger size="sm" aria-label={label.field(def, subject)}>
          <SelectValue>
            {(value: unknown) => <RelationCell resource={target} value={String(value)} tight />}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {keys.map((value) => (
            <SelectItem key={value} value={value}>
              <RelationCell resource={target} value={value} tight />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function SeriesTiles({
  def,
  series,
  on: isOn,
  totals,
  onToggle,
}: {
  readonly def: ResourceDef;
  readonly series: readonly FieldDef[];
  readonly on: (field: FieldDef) => boolean;
  readonly totals: readonly number[];
  readonly onToggle: (name: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const seriesId = useId();
  const label = useLabel();
  const format = useFormat();
  return (
    <div
      role="group"
      aria-label={t(($) => $.views.chart.series)}
      className="flex flex-wrap items-stretch gap-2"
    >
      {series.map((field, index) => {
        const on = isOn(field);
        return (
          <div
            key={field.name}
            data-on={on ? "" : undefined}
            className="relative flex min-w-36 flex-col items-start gap-0.5 rounded-md border border-border-subtle px-3 py-2 opacity-50 transition-[opacity,border-color] duration-fast hover:border-border data-on:opacity-100"
          >
            <button
              type="button"
              aria-pressed={on}
              aria-labelledby={`${seriesId}-${String(index)}-label ${seriesId}-${String(index)}-total`}
              onClick={() => onToggle(field.name)}
              className="absolute inset-0 cursor-pointer rounded-md outline-none focus-visible:focus-ring"
            />
            <span
              id={`${seriesId}-${String(index)}-label`}
              className="flex items-center gap-1.5 text-xs text-text-secondary"
            >
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: COLORS[index] }}
              />
              {label.field(def, field)}
            </span>
            <span
              id={`${seriesId}-${String(index)}-total`}
              className="text-xl font-medium text-text-strong tabular-nums"
            >
              {format.number(totals[index] ?? 0)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ChartBody({
  view,
  activeId,
  fields,
}: {
  readonly view: ViewContext;
  readonly activeId?: string;
  readonly fields?: readonly string[];
}) {
  const { t } = useTranslation();
  const label = useLabel();
  const format = useFormat();
  const edit = useQuickEdit(view.resource);
  const { def, shape } = view;
  const period = shape.period ?? shape.time;
  const readings = shape.period === undefined && shape.time !== undefined;
  const series = pickFields(def, fields, shape.metrics).slice(0, MAX_SERIES);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState(series[0]?.name);
  const base = period === undefined ? view.query : latestFirst(view.query, period);
  const { subject, scoped, keys, key, setPicked, rows } = useSubjectRows(view, base, readings);
  const shown = rows.rows.map(edit.shown);
  const month = format.dateFormat({ month: "short", year: "numeric", timeZone: format.timeZone });
  const data = shown
    .map((row) => {
      const when = period === undefined ? undefined : parseWhen(row[period.name], format.timeZone);
      return {
        [PERIOD_KEY]: when === undefined ? "" : month.format(when),
        [DATE_KEY]: when,
        at: when?.getTime() ?? 0,
        ...Object.fromEntries(series.map((field) => [field.name, toNumber(row[field.name]) ?? 0])),
      };
    })
    .toSorted((left, right) => left.at - right.at);
  const visible = series.filter((field) =>
    readings ? field.name === focus : !hidden.has(field.name),
  );
  const totals = series.map((field) =>
    readings
      ? (toNumber(shown[0]?.[field.name]) ?? 0)
      : shown.reduce((sum, row) => sum + (toNumber(row[field.name]) ?? 0), 0),
  );
  const dated = data.every((point) => point[DATE_KEY] !== undefined);
  const target = subject === undefined ? undefined : view.find(relationResource(subject) ?? "");
  const toggle = (name: string) =>
    readings
      ? setFocus(name)
      : setHidden((current) => {
          const next = new Set(current);
          if (next.has(name)) next.delete(name);
          else if (series.length - next.size > 1) next.add(name);
          return next;
        });
  const columns = [period, ...series].filter((field): field is FieldDef => field !== undefined);
  const digits = new Map(
    columns.map((field) => [field.name, fractionDigits(shown.map((row) => row[field.name]))]),
  );
  return (
    <ViewFrame
      view={view}
      rows={rows}
      label={t(($) => $.views.chart.label, { resource: label.resource(def) })}
      slot="chart-view"
      skeleton={<ChartSkeleton />}
    >
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <section
          aria-label={t(($) => $.views.chart.label, { resource: label.resource(def) })}
          className="flex flex-col gap-3 border-b border-border p-(--gutter)"
        >
          {scoped || subject === undefined || target === undefined || key === undefined ? null : (
            <SubjectPicker
              def={def}
              subject={subject}
              target={target}
              keys={keys}
              value={key}
              onPick={setPicked}
            />
          )}
          <SeriesTiles
            def={def}
            series={series}
            on={(field) => (readings ? focus === field.name : !hidden.has(field.name))}
            totals={totals}
            onToggle={toggle}
          />
          {(readings ? data.length > 1 : data.length > 0) ? (
            <ChartCanvas
              kind={readings ? "area" : "stacked-bar"}
              label={t(($) => $.views.chart.label, { resource: label.resource(def) })}
              data={data}
              x={readings || dated ? DATE_KEY : PERIOD_KEY}
              series={visible.map((field) => ({
                key: field.name,
                label: label.field(def, field),
                color: COLORS[series.indexOf(field)] ?? "",
              }))}
              format={(value) => format.number(value)}
              legend={false}
              className={CHART_HEIGHT}
            />
          ) : null}
        </section>
        <ReadTable
          look="sheet"
          columns={columns.map((field) => ({
            key: field.name,
            head: label.field(def, field),
            headClassName: field === period ? "text-start" : "text-end",
            cellClassName: field === period ? "text-start" : "text-end",
            cell: (row: Row) => (
              <QuickField
                def={def}
                field={field}
                row={row}
                edit={edit}
                className={field === period ? undefined : "justify-end"}
              >
                <Cell def={def} field={field} record={row} digits={digits.get(field.name)} />
              </QuickField>
            ),
          }))}
          rows={shown}
          rowKey={(row) => view.idOf(row)}
          {...(activeId === undefined ? {} : { activeKey: activeId })}
          onRowClick={(row) => view.open(view.idOf(row))}
        />
        <MoreRows rows={rows} />
      </div>
    </ViewFrame>
  );
}

export function ChartView(props: ChartViewProps): ReactElement | null {
  const view = useViewContext(props);
  if (view === undefined) return null;
  return (
    <ChartBody
      key={view.def.name}
      view={view}
      {...(props.fields === undefined ? {} : { fields: props.fields })}
      {...(props.activeId === undefined ? {} : { activeId: props.activeId })}
    />
  );
}
