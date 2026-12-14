import type { AdminResource, FieldDef, ResourceDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { isEmptyValue } from "@admigo/core/primitives";
import { useId } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  captioned,
  Cell,
  defaultQuery,
  isStatusResource,
  listQuery,
  ofTotal,
  recordId,
  statusShape,
} from "@/entities/resource";
import type { StatusShape } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { Separated } from "@/shared/ui/blocks";
import { Progress } from "@/shared/ui/data";
import { resourceNamed } from "../model/spec";
import { Chrome, Quiet, RowsPending, WidgetFrame, splitChrome } from "./frame";
import type { WidgetChrome } from "./frame";
import { Failed } from "./tiles";

type Row = Readonly<Record<string, unknown>>;

const SURFACE = "list";
const SECTION_ROWS = 50;
const PENDING_ROWS = 3;
const TILE_GRID = "flex flex-wrap gap-2";
const TILE =
  "flex min-w-0 grow basis-44 flex-col justify-between gap-1 rounded-md border border-border-subtle p-3.5";

export interface StatusSectionProps extends WidgetChrome {
  readonly resource: string;
  readonly title?: string;
  readonly description?: string | false;
  readonly limit?: number;
  readonly heading?: boolean;
  readonly renderRow?: (row: Row, def: ResourceDef) => ReactNode;
}

export interface StatusBoardProps {
  readonly resources?: readonly string[];
  readonly title?: string;
  readonly description?: string;
  readonly limit?: number;
  readonly className?: string;
  readonly children?: ReactNode;
}

function fieldOf(def: ResourceDef, name: string | undefined): FieldDef | undefined {
  return name === undefined ? undefined : def.fields.find((field) => field.name === name);
}

function Value({
  def,
  name,
  row,
}: {
  readonly def: ResourceDef;
  readonly name: string | undefined;
  readonly row: Row;
}): ReactElement | null {
  const field = fieldOf(def, name);
  if (field === undefined) return null;
  return <Cell def={def} field={field} record={row} value={row[field.name]} />;
}

function Fact({
  def,
  name,
  row,
}: {
  readonly def: ResourceDef;
  readonly name: string;
  readonly row: Row;
}): ReactElement | null {
  const label = useLabel();
  const field = fieldOf(def, name);
  const value = row[name];
  if (field === undefined || value === undefined || value === null || value === "") return null;
  return (
    <span data-slot="status-fact" className="inline-flex min-w-0 items-baseline gap-1.5 text-xs">
      <span className="shrink-0 text-text-secondary">{label.field(def, field, SURFACE)}</span>
      <span className="min-w-0 text-text tabular-nums">
        <Cell def={def} field={field} record={row} value={value} />
      </span>
    </span>
  );
}

function FactValue({ text }: { readonly text: string }): ReactElement {
  const { t } = useTranslation();
  const share = ofTotal(text);
  if (share !== undefined)
    return (
      <Progress
        layout="stacked"
        value={share.value}
        max={share.total}
        label={text}
        text={t(($) => $.widgets.ofTotal, share)}
      />
    );
  const split = captioned(text);
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="text-base font-semibold wrap-break-word text-text-strong tabular-nums">
        {split?.text ?? text}
      </span>
      {split === undefined ? null : (
        <span className="text-xs text-text-secondary">{split.caption}</span>
      )}
    </span>
  );
}

function FactTiles({
  def,
  rows,
  shape,
}: {
  readonly def: ResourceDef;
  readonly rows: readonly Row[];
  readonly shape: Extract<StatusShape, { readonly kind: "facts" }>;
}): ReactElement {
  return (
    <ul className={TILE_GRID}>
      {rows.map((row, index) => {
        const value = row[shape.value];
        return (
          <li key={String(recordId(def, row) ?? index)} data-slot="status-tile" className={TILE}>
            <span className="text-xs text-text-secondary">{String(row[shape.label] ?? "")}</span>
            {typeof value === "string" ? (
              <FactValue text={value} />
            ) : (
              <span className="text-base font-semibold text-text-strong tabular-nums">
                <Value def={def} name={shape.value} row={row} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function BreakdownTiles({
  def,
  rows,
  shape,
}: {
  readonly def: ResourceDef;
  readonly rows: readonly Row[];
  readonly shape: Extract<StatusShape, { readonly kind: "tiles" }>;
}): ReactElement {
  return (
    <ul className={TILE_GRID}>
      {rows.map((row, index) => (
        <li key={String(recordId(def, row) ?? index)} data-slot="status-tile" className={TILE}>
          <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-text-secondary">
            <Separated>
              {shape.labels.map((name) =>
                isEmptyValue(row[name]) ? null : (
                  <Value key={name} def={def} name={name} row={row} />
                ),
              )}
            </Separated>
          </span>
          {shape.value === undefined ? null : (
            <span className="text-base font-semibold text-text-strong tabular-nums">
              <Value def={def} name={shape.value} row={row} />
            </span>
          )}
          {shape.rest.length === 0 ? null : (
            <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
              {shape.rest.map((name) => (
                <Fact key={name} def={def} name={name} row={row} />
              ))}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Usage({
  def,
  row,
  count,
  cap,
}: {
  readonly def: ResourceDef;
  readonly row: Row;
  readonly count: string;
  readonly cap: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const field = fieldOf(def, count);
  const used = row[count];
  const most = row[cap];
  if (field === undefined || typeof used !== "number") return null;
  const name = label.field(def, field, SURFACE);
  if (typeof most !== "number" || most <= 0) return <Fact def={def} name={count} row={row} />;
  return (
    <span data-slot="status-usage" className="inline-flex min-w-0 items-center gap-1.5 text-xs">
      <span className="shrink-0 text-text-secondary">{name}</span>
      <Progress
        value={used}
        max={most}
        label={name}
        tone={used >= most ? "negative" : undefined}
        text={t(($) => $.widgets.ofTotal, { value: used, total: most })}
      />
    </span>
  );
}

function MonitorRows({
  def,
  rows,
  shape,
}: {
  readonly def: ResourceDef;
  readonly rows: readonly Row[];
  readonly shape: Extract<StatusShape, { readonly kind: "monitor" }>;
}): ReactElement {
  return (
    <ul className="flex min-w-0 flex-col divide-y divide-border-subtle">
      {rows.map((row, index) => {
        const error = shape.error === undefined ? undefined : row[shape.error];
        return (
          <li
            key={String(recordId(def, row) ?? index)}
            data-slot="status-row"
            className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5 py-2 first:pt-0 last:pb-0"
          >
            <span className="flex max-w-full min-w-0 basis-64 items-center gap-2">
              <span className="min-w-0 text-sm font-medium text-pretty wrap-break-word text-text-strong">
                {String(row[shape.title] ?? "")}
              </span>
              <span className="shrink-0">
                <Value def={def} name={shape.state} row={row} />
              </span>
            </span>
            {shape.usage.map((pair) => (
              <Usage key={pair.count} def={def} row={row} count={pair.count} cap={pair.cap} />
            ))}
            {[...shape.counters, ...shape.details, ...shape.times].map((name) => (
              <Fact key={name} def={def} name={name} row={row} />
            ))}
            {typeof error === "string" && error !== "" ? (
              <p
                data-slot="status-error"
                title={error}
                className="basis-full truncate text-xs text-destructive-foreground"
              >
                {error}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function SectionBody({
  def,
  rows,
  renderRow,
}: {
  readonly def: ResourceDef;
  readonly rows: readonly Row[];
  readonly renderRow: StatusSectionProps["renderRow"];
}): ReactElement {
  if (renderRow !== undefined)
    return (
      <ul className="flex min-w-0 flex-col gap-2">
        {rows.map((row, index) => (
          <li key={String(recordId(def, row) ?? index)}>{renderRow(row, def)}</li>
        ))}
      </ul>
    );
  const shape = statusShape(def);
  if (shape.kind === "facts") return <FactTiles def={def} rows={rows} shape={shape} />;
  if (shape.kind === "tiles") return <BreakdownTiles def={def} rows={rows} shape={shape} />;
  return <MonitorRows def={def} rows={rows} shape={shape} />;
}

function ViewAll({
  resource,
  total,
}: {
  readonly resource: AdminResource;
  readonly total: number;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Link
      to={ROUTE_PATHS.list}
      params={{ resource: resource.def.name }}
      className="rounded-sm text-sm font-medium text-text-secondary outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
    >
      {t(($) => $.record.viewAll, { count: total })}
    </Link>
  );
}

function StatusSectionBody({
  resource: name,
  title,
  description,
  limit = SECTION_ROWS,
  heading = true,
  renderRow,
}: Omit<StatusSectionProps, keyof WidgetChrome>): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const label = useLabel();
  const resource = resourceNamed(admin, name, "StatusSection");
  const { def } = resource;
  const query = {
    ...defaultQuery(def),
    page: { kind: "offset" as const, page: 1, perPage: limit },
  };
  const list = useQuery(listQuery(resource, query));
  const rows = list.data?.items ?? [];
  const total = list.data?.total;
  const more = total !== undefined && total > rows.length && def.operations.list;
  const about = description === false ? undefined : (description ?? def.description);
  return (
    <WidgetFrame
      slot="status-section"
      heading={heading}
      title={title ?? label.resource(def)}
      {...(about === undefined ? {} : { description: about })}
      {...(more ? { aside: <ViewAll resource={resource} total={total} /> } : {})}
    >
      {list.error !== null && list.data === undefined ? (
        <Failed retry={() => void list.refetch()} />
      ) : list.data === undefined ? (
        <RowsPending rows={PENDING_ROWS} />
      ) : rows.length === 0 ? (
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      ) : (
        <SectionBody def={def} rows={rows} renderRow={renderRow} />
      )}
    </WidgetFrame>
  );
}

export function StatusSection(props: StatusSectionProps): ReactElement {
  const [chrome, rest] = splitChrome(props);
  return (
    <Chrome chrome={chrome}>
      <StatusSectionBody {...rest} />
    </Chrome>
  );
}

export function StatusBoard({
  resources,
  title,
  description,
  limit,
  className,
  children,
}: StatusBoardProps): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const names =
    resources ??
    admin.resources.filter(({ def }) => isStatusResource(def)).map(({ def }) => def.name);
  const heading = useId();
  const lone = names.length === 1 && title !== undefined;
  const about = description ?? (lone ? admin.findResource(names[0])?.def.description : undefined);
  return (
    <section
      aria-labelledby={heading}
      tabIndex={0}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto outline-none focus-visible:focus-ring"
    >
      <div
        data-slot="status-board"
        className={cn("flex w-full flex-col gap-6 p-(--gutter) pb-8", className)}
      >
        <header className="flex min-h-7 min-w-0 flex-col gap-1">
          <h1 id={heading} className="text-lg font-semibold text-text-strong">
            {title ?? t(($) => $.widgets.status)}
          </h1>
          {about === undefined ? null : (
            <p className="text-sm text-pretty text-text-secondary">{about}</p>
          )}
        </header>
        {names.map((name) => (
          <StatusSection
            key={name}
            resource={name}
            heading={!lone}
            {...(limit === undefined ? {} : { limit })}
          />
        ))}
        {children}
      </div>
    </section>
  );
}
