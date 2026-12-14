import { cn } from "cn";
import type { AdminResource, FieldDef, Query } from "@admigo/core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { addDays, format as formatDate, parseISO } from "date-fns";
import { createContext, use, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  breakdownField,
  Cell,
  dueField,
  emptyCopy,
  eventField,
  useTemplate,
  listQuery,
  mainMeasure,
  RecordLine,
  ResourceEmpty,
  recordFace,
  relationResource,
  searchFor,
  terminalValues,
  titleField,
} from "@/entities/resource";
import { useRecordPeek } from "@/features/peek-record";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { useElementWidth } from "@/shared/lib";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/shared/ui/shadcn";
import { useWidgetPeriod } from "../model/period";
import { fieldNamed, resourceNamed } from "../model/spec";
import { Chrome, Quiet, RowsPending, WidgetFrame, splitChrome } from "./frame";
import type { WidgetChrome } from "./frame";
import { Failed } from "./tiles";
import { PageTurner, ReadTable } from "@/shared/ui/data";

const SURFACE: LabelSurface = "list";

type Row = Readonly<Record<string, unknown>>;

export type RecordListColumn =
  | string
  | {
      readonly id: string;
      readonly label: string;
      readonly render: (row: Row) => ReactNode;
      readonly align?: "start" | "end";
    };

export interface RecordListProps extends WidgetChrome {
  readonly resource: string;
  readonly variant?: "table" | "due" | "feed" | "rows";
  readonly filters?: Query["filters"];
  readonly sort?: Query["sort"];
  readonly columns?: readonly RecordListColumn[];
  readonly secondary?: string;
  readonly trailing?: string;
  readonly time?: string;
  readonly limit?: number;
  readonly pageSize?: number;
  readonly label?: string;
  readonly heading?: boolean;
  readonly count?: boolean;
  readonly footer?: { readonly label: string };
  readonly open?: "page" | "peek";
}

const OpenIn = createContext<"page" | "peek">("page");
type Group = "dueOverdue" | "dueToday" | "dueWeek" | "dueLater";

const DEFAULT_LIMIT = 8;
const FIRST_PAGE = 1;
const ISO_DATE = "yyyy-MM-dd";
const WEEK = 7;
const FOREIGN_KEY = /(_id|Id)$/;
const TIME_FROM = 576;
const RELATION_FROM = 416;
const GROUPS: readonly Group[] = ["dueOverdue", "dueToday", "dueWeek", "dueLater"];

interface Columns {
  readonly status: FieldDef | undefined;
  readonly measure: FieldDef | undefined;
  readonly time: FieldDef | undefined;
  readonly relation: FieldDef | undefined;
  readonly text: FieldDef | undefined;
}

const AUDIT_ACTOR = /(^|_)(created|updated|modified|deleted)_?by(_?id)?$/i;
const PROSE = /^(summary|message|description|details|notes?|body|text|comment)$/i;

function useColumns(resource: AdminResource, time: FieldDef | undefined): Columns {
  const { statuses } = useSettings();
  const admin = useAdmin();
  const { def } = resource;
  const status = breakdownField(def, {
    has: (owner, field) => statuses[`${owner}.${field}`] !== undefined,
  });
  const measure = mainMeasure(def)?.field;
  const relations = def.fields.filter((field) => {
    const target = admin.findResource(relationResource(field));
    return (
      field.relation?.kind === "belongsTo" &&
      target !== undefined &&
      target.def.name !== def.name &&
      titleField(target.def) !== undefined
    );
  });
  const owned = relations.filter((field) => !AUDIT_ACTOR.test(field.name));
  const relation = owned.find((field) => !FOREIGN_KEY.test(field.name)) ?? owned[0] ?? relations[0];
  const text =
    titleField(def) === undefined
      ? (def.fields.find((field) => field.type === "text") ??
        def.fields.find(
          (field) =>
            field.type === "string" && PROSE.test(field.name) && field.name !== def.idField,
        ) ??
        def.fields.find((field) => field.type === "string" && field.name !== def.idField))
      : undefined;
  return { status, measure, time, relation, text };
}

function openFilters(status: FieldDef | undefined): Query["filters"] {
  if (status === undefined || status.filterOps?.includes("in") !== true) return [];
  const terminal = terminalValues(status);
  if (terminal.length === 0) return [];
  return [
    {
      field: status.name,
      op: "in",
      value: (status.enumValues ?? []).filter((value) => !terminal.includes(value)),
    },
  ];
}

function Headline({
  resource,
  row,
  text,
}: {
  readonly resource: AdminResource;
  readonly row: Row;
  readonly text: FieldDef | undefined;
}): ReactElement {
  const value = text === undefined ? undefined : row[text.name];
  if (typeof value !== "string") return <RecordLine resource={resource} value={row} />;
  return <span className="line-clamp-2 text-sm text-pretty text-text">{value}</span>;
}

function RowLink({
  resource,
  row,
  children,
}: {
  readonly resource: AdminResource;
  readonly row: Row;
  readonly children: ReactNode;
}): ReactElement {
  const id = recordFace(resource.def, row).id;
  const openIn = use(OpenIn);
  const peek = useRecordPeek();
  if (id === undefined || !resource.def.operations.get) return <>{children}</>;
  return (
    <Link
      to={ROUTE_PATHS.record}
      params={{ resource: resource.def.name, id: String(id) }}
      onClick={(event) => {
        if (openIn !== "peek" || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        peek.open(resource.def.name, id);
      }}
      className="-mx-1 block min-w-0 rounded-sm px-1 outline-none focus-visible:focus-ring"
    >
      {children}
    </Link>
  );
}

function TableRows({
  resource,
  rows,
  columns,
}: {
  readonly resource: AdminResource;
  readonly rows: readonly Row[];
  readonly columns: Columns;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { def } = resource;
  const extra = [columns.relation, columns.status, columns.measure, columns.time].filter(
    (field): field is FieldDef => field !== undefined,
  );
  const titled = titleField(def) !== undefined;
  const [measure, width] = useElementWidth<HTMLDivElement>();
  const shown = extra.filter(
    (field) =>
      width === 0 ||
      ((field !== columns.time || width >= TIME_FROM) &&
        (field !== columns.relation || width >= RELATION_FROM)),
  );
  return (
    <div ref={measure}>
      <ReadTable
        columns={[
          {
            key: "record",
            head: label.resource(def),
            headClassName: `${titled ? "w-full max-w-0" : "w-px whitespace-nowrap"} text-start`,
            cellClassName: titled ? "max-w-0" : "whitespace-nowrap",
            cell: (row: Row) => (
              <RowLink resource={resource} row={row}>
                {titled ? (
                  <RecordLine resource={resource} value={row} />
                ) : (
                  <span className="font-medium text-text-strong tabular-nums">
                    {t(($) => $.shell.recordTitle, { id: String(recordFace(def, row).id ?? "") })}
                  </span>
                )}
              </RowLink>
            ),
          },
          ...shown.map((field) => ({
            key: field.name,
            head: label.field(def, field, SURFACE),
            headClassName: `${!titled && field === columns.relation ? "w-full" : "w-px"} whitespace-nowrap ${field === columns.measure ? "text-end" : "text-start"}`,
            cellClassName: `max-w-48 whitespace-nowrap ${field === columns.measure ? "text-end tabular-nums" : ""}`,
            cell: (row: Row) => <Cell def={def} field={field} record={row} />,
          })),
        ]}
        rows={rows}
        rowKey={(row, index) => String(recordFace(def, row).id ?? index)}
      />
    </div>
  );
}

const NUMERIC_TYPES: ReadonlySet<FieldDef["type"]> = new Set(["money", "number", "integer"]);

type Chosen =
  { readonly kind: "field"; readonly field: FieldDef } | Extract<RecordListColumn, object>;

function chosenKey(column: Chosen): string {
  return "kind" in column ? column.field.name : column.id;
}

function ChosenRows({
  resource,
  rows,
  fields,
}: {
  readonly resource: AdminResource;
  readonly rows: readonly Row[];
  readonly fields: readonly Chosen[];
}): ReactElement {
  const label = useLabel();
  const { def } = resource;
  const align = (column: Chosen) =>
    "kind" in column
      ? NUMERIC_TYPES.has(column.field.type)
        ? "text-end tabular-nums"
        : "text-start"
      : column.align === "end"
        ? "text-end tabular-nums"
        : "text-start";
  const cell = (column: Chosen, row: Row): ReactNode =>
    "kind" in column ? <Cell def={def} field={column.field} record={row} /> : column.render(row);
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      <ReadTable
        columns={fields.map((column, at) => ({
          key: chosenKey(column),
          head: "kind" in column ? label.field(def, column.field, SURFACE) : column.label,
          headClassName: `whitespace-nowrap ${align(column)}`,
          cellClassName: `max-w-48 truncate whitespace-nowrap ${align(column)}`,
          cell: (row: Row) =>
            at === 0 ? (
              <RowLink resource={resource} row={row}>
                {cell(column, row)}
              </RowLink>
            ) : (
              cell(column, row)
            ),
        }))}
        rows={rows}
        rowKey={(row, index) => String(recordFace(def, row).id ?? index)}
      />
    </div>
  );
}

function groupOf(value: unknown, today: string): Group {
  const day = typeof value === "string" ? value.slice(0, ISO_DATE.length) : "";
  if (day < today) return "dueOverdue";
  if (day === today) return "dueToday";
  const week = formatDate(addDays(parseISO(today), WEEK), ISO_DATE);
  return day <= week ? "dueWeek" : "dueLater";
}

function DueRows({
  resource,
  rows,
  columns,
}: {
  readonly resource: AdminResource;
  readonly rows: readonly Row[];
  readonly columns: Columns;
}): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const { today } = useWidgetPeriod(false).windows;
  const { def } = resource;
  const time = columns.time;
  return (
    <div className="@container/due flex flex-col gap-3">
      {GROUPS.map((group) => {
        const members = rows.filter(
          (row) => groupOf(time === undefined ? "" : row[time.name], today) === group,
        );
        if (members.length === 0) return null;
        return (
          <div key={group} data-slot="due-group" className="flex flex-col">
            <h3
              className={`flex items-center gap-2 pb-1 text-xs font-medium ${group === "dueOverdue" ? "text-destructive-foreground" : "text-text-secondary"}`}
            >
              {t(($) => $.widgets[group])}
              <span className="tabular-nums">{format.number(members.length)}</span>
            </h3>
            <ul className="flex flex-col">
              {members.map((row, index) => (
                <li
                  key={String(recordFace(def, row).id ?? index)}
                  className="grid min-h-8 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-3 border-b border-border-subtle last:border-b-0 @max-[40rem]/due:grid-cols-[minmax(0,1fr)_auto_auto] @max-[30rem]/due:grid-cols-[auto_minmax(0,1fr)] @max-[30rem]/due:gap-y-0.5 @max-[30rem]/due:py-1.5"
                >
                  <span className="min-w-0 @max-[30rem]/due:col-span-2 @max-[30rem]/due:[&_[data-slot=record-line]>span:last-child]:whitespace-normal">
                    <RowLink resource={resource} row={row}>
                      <RecordLine resource={resource} value={row} />
                    </RowLink>
                  </span>
                  <span className="flex max-w-56 min-w-0 justify-end @max-[40rem]/due:hidden">
                    {columns.relation === undefined ? null : (
                      <Cell def={def} field={columns.relation} record={row} />
                    )}
                  </span>
                  <span className="max-w-40 truncate @max-[30rem]/due:ps-6">
                    {columns.status === undefined ? null : (
                      <Cell def={def} field={columns.status} record={row} />
                    )}
                  </span>
                  <span
                    className={cn(
                      "text-end text-xs text-text-secondary tabular-nums @max-[30rem]/due:justify-self-end",
                      time?.type === "datetime" ? "w-28" : "w-20",
                    )}
                  >
                    {time === undefined || typeof row[time.name] !== "string"
                      ? null
                      : time.type === "datetime"
                        ? format.listDateTime(String(row[time.name]))
                        : format.date(String(row[time.name]))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

function useWholeItems(): RefObject<HTMLDivElement | null> {
  const group = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = group.current;
    if (element === null) return undefined;
    const mark = () => {
      const frame = element.getBoundingClientRect();
      for (const item of element.children) {
        if (!(item instanceof HTMLElement)) continue;
        const box = item.getBoundingClientRect();
        item.inert = box.left >= frame.right - 1 || box.right <= frame.left + 1;
      }
    };
    mark();
    const observer = new ResizeObserver(mark);
    observer.observe(element);
    return () => observer.disconnect();
  });
  return group;
}

function FeedRows({
  resource,
  rows,
  columns,
}: {
  readonly resource: AdminResource;
  readonly rows: readonly Row[];
  readonly columns: Columns;
}): ReactElement {
  const format = useFormat();
  const { def } = resource;
  const time = columns.time;
  const group = useWholeItems();
  return (
    <ItemGroup
      ref={group}
      className="min-h-0 flex-1 flex-wrap content-start gap-0 overflow-hidden has-data-[size=sm]:gap-0"
    >
      {rows.map((row, index) => {
        const when = time === undefined ? undefined : row[time.name];
        return (
          <Item
            key={String(recordFace(def, row).id ?? index)}
            role="listitem"
            size="sm"
            className="min-h-10 w-full shrink-0 flex-wrap items-stretch gap-x-3 gap-y-1 rounded-none border-0 border-b border-border-subtle px-0 py-1.5 last:border-b-0 inert:invisible"
          >
            {columns.status === undefined ? null : (
              <ItemMedia className="w-4 shrink-0 justify-center [&_[data-slot=status-text]>span:last-child]:sr-only">
                <Cell def={def} field={columns.status} record={row} />
              </ItemMedia>
            )}
            <ItemContent className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-3 gap-y-1">
              <ItemTitle className="w-auto max-w-full min-w-0 text-sm font-normal">
                <RowLink resource={resource} row={row}>
                  <Headline resource={resource} row={row} text={columns.text} />
                </RowLink>
              </ItemTitle>
            </ItemContent>
            <ItemActions className="shrink-0 gap-3">
              {columns.measure?.type !== "money" ? null : (
                <span className="text-sm font-medium whitespace-nowrap text-text-strong tabular-nums">
                  <Cell def={def} field={columns.measure} record={row} />
                </span>
              )}
              <span className="min-w-20 text-end text-xs whitespace-nowrap text-text-secondary">
                {typeof when === "string" ? format.relative(when) : null}
              </span>
            </ItemActions>
            {columns.relation === undefined ? null : (
              <span
                className={cn(
                  "flex min-w-0 basis-full text-sm text-text-secondary",
                  columns.status !== undefined && "ps-7",
                )}
              >
                <Cell def={def} field={columns.relation} record={row} />
              </span>
            )}
          </Item>
        );
      })}
    </ItemGroup>
  );
}

function LineRows({
  resource,
  rows,
  secondary,
  trailing,
}: {
  readonly resource: AdminResource;
  readonly rows: readonly Row[];
  readonly secondary: string | undefined;
  readonly trailing: FieldDef | undefined;
}): ReactElement {
  const fill = useTemplate();
  const { def } = resource;
  return (
    <ul className="flex flex-col">
      {rows.map((row, index) => {
        const line = secondary === undefined ? undefined : fill(secondary, row, { def });
        return (
          <li
            key={String(recordFace(def, row).id ?? index)}
            data-slot="record-list-row"
            className="flex min-h-11 items-center gap-3 border-b border-border-subtle py-1.5 last:border-b-0"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <RowLink resource={resource} row={row}>
                <RecordLine resource={resource} value={row} />
              </RowLink>
              {line === undefined ? null : (
                <span
                  data-slot="record-list-secondary"
                  className="truncate ps-7 text-xs text-text-secondary"
                >
                  {line}
                </span>
              )}
            </span>
            {trailing === undefined ? null : (
              <span data-slot="record-list-trailing" className="flex shrink-0 justify-end">
                <Cell def={def} field={trailing} record={row} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RecordListBody({
  resource: name,
  variant = "table",
  filters = [],
  sort,
  columns: chosen,
  secondary,
  trailing,
  time: timeName,
  limit = DEFAULT_LIMIT,
  pageSize,
  label: title,
  heading: headed = true,
  count = false,
  footer,
}: Omit<RecordListProps, keyof WidgetChrome>): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const [at, setAt] = useState(FIRST_PAGE);
  const resource = resourceNamed(admin, name, "RecordList");
  const time =
    timeName !== undefined
      ? fieldNamed(resource, timeName, "RecordList")
      : variant === "due"
        ? dueField(resource.def)
        : eventField(resource.def);
  if (variant === "due" && time === undefined) {
    throw new Error(`RecordList: "${name}" has no due date; pass time.`);
  }
  const columns = useColumns(resource, time);
  const fields = chosen?.map((column): Chosen =>
    typeof column === "string"
      ? { kind: "field", field: fieldNamed(resource, column, "RecordList") }
      : column,
  );
  const end = trailing === undefined ? undefined : fieldNamed(resource, trailing, "RecordList");
  const open = openFilters(columns.status);
  const scoped = variant === "due" ? [...filters, ...open] : filters;
  const order: Query["sort"] =
    sort ??
    (time === undefined ? [] : [{ field: time.name, dir: variant === "due" ? "asc" : "desc" }]);
  const query: Query = {
    filters:
      variant === "due" && time !== undefined && time.filterOps?.includes("isNull") === true
        ? [...scoped, { field: time.name, op: "isNull", value: false }]
        : scoped,
    sort: order,
    page: { kind: "offset", page: FIRST_PAGE, perPage: limit },
  };
  const shown: Query =
    pageSize === undefined
      ? query
      : { ...query, page: { kind: "offset", page: at, perPage: pageSize } };
  const rows = useQuery({ ...listQuery(resource, shown), placeholderData: keepPreviousData });
  const heading =
    title ??
    (variant === "due"
      ? t(($) => $.widgets.dueSoon)
      : t(($) => $.widgets.latest, { resource: label.resourceInline(resource.def) }));
  const items: readonly Row[] = rows.data?.items ?? [];
  const link = (
    <Link
      to={ROUTE_PATHS.list}
      params={{ resource: resource.def.name }}
      search={searchFor(resource, query)}
      className="rounded-sm text-sm font-medium text-text-secondary outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
    >
      {footer?.label ?? t(($) => $.widgets.viewAll)}
    </Link>
  );
  const total = rows.data?.total;
  const pages =
    pageSize === undefined || total === undefined ? 1 : Math.max(1, Math.ceil(total / pageSize));
  return (
    <WidgetFrame
      title={heading}
      slot={`record-list-${variant}`}
      fill={variant === "feed"}
      heading={headed}
      {...(count && total !== undefined ? { count: total } : {})}
      {...(footer === undefined ? { aside: link } : { footer: link })}
    >
      {rows.error !== null ? (
        <Failed retry={() => void rows.refetch()} />
      ) : rows.data === undefined ? (
        <RowsPending rows={Math.min(limit, DEFAULT_LIMIT)} />
      ) : items.length === 0 ? (
        <Quiet>
          {emptyCopy(resource.def).title === undefined ? (
            variant === "due" ? (
              t(($) => $.widgets.nothingDue)
            ) : (
              t(($) => $.widgets.empty)
            )
          ) : (
            <ResourceEmpty def={resource.def} />
          )}
        </Quiet>
      ) : variant === "due" ? (
        <DueRows resource={resource} rows={items} columns={columns} />
      ) : variant === "feed" ? (
        <FeedRows resource={resource} rows={items} columns={columns} />
      ) : variant === "rows" ? (
        <LineRows resource={resource} rows={items} secondary={secondary} trailing={end} />
      ) : fields !== undefined && fields.length > 0 ? (
        <ChosenRows resource={resource} rows={items} fields={fields} />
      ) : (
        <TableRows resource={resource} rows={items} columns={columns} />
      )}
      {pages <= 1 ? null : (
        <PageTurner
          slot="record-list-pager"
          className="justify-end pt-2"
          label={t(($) => $.list.pageOf, { page: at, pages })}
          back={at > FIRST_PAGE}
          next={at < pages}
          onTurn={(step) => setAt(at + step)}
        />
      )}
    </WidgetFrame>
  );
}

export function RecordList(props: RecordListProps): ReactElement {
  const [chrome, { open = "page", ...rest }] = splitChrome(props);
  return (
    <Chrome chrome={chrome}>
      <OpenIn value={open}>
        <RecordListBody {...rest} />
      </OpenIn>
    </Chrome>
  );
}
