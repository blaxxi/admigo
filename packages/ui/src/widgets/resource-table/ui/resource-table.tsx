import { ArrowLeftDoubleIcon, ArrowRightDoubleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { FieldDef, Query } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  countQuery,
  defaultQuery,
  firstPage,
  periodField,
  periodUnit,
  ResourceEmpty,
  routeSearch,
  rowKey,
  useMoneyText,
  usePermissions,
  ListMetaScope,
} from "@/entities/resource";
import { useLabel } from "@/shared/i18n";
import { useDelayedVisibility, useElementWidth, useMediaQuery } from "@/shared/lib";
import { PageTurner } from "@/shared/ui/data";
import { Button } from "@/shared/ui/shadcn";
import { sumUnderColumn, useColumnSum } from "../model/aggregates";
import type { TreeSlot } from "@/entities/resource";
import type { ColumnSpec, Row } from "../model/columns";
import type { Rows } from "../model/use-rows";
import { useSettings } from "@/shared/config";
import { CellActions, useCellActionLabels, useHasBulkActions } from "@/features/edit-record";
import { groupRows, rankedRows } from "../model/grouping";
import { useNestedRows } from "./preview-table";
import type { GroupItem } from "../model/grouping";
import { useColumnLayout } from "../model/use-column-layout";
import { treeRows } from "../model/tree";
import { useCellEditing } from "../model/use-cell-editing";
import { visibleColumns } from "../model/use-table-model";
import { searchParam } from "../model/searchable";
import type { TableModel } from "../model/use-table-model";
import { ACTIONS_PX, HOVER_QUERY, leadWidth } from "../model/grid";
import { Grid } from "./grid";
import { ListError } from "./list-error";
import { RefetchNotice } from "./refetch-notice";
import { StackedRows } from "./stacked-rows";

const FOCUS_ROOM_PX = 8;
const MIN_PAGES_TO_JUMP = 3;

const PHONE_QUERY = "(width < 640px)";
const DESKTOP_QUERY = "(width >= 1280px)";
const NO_GROUPS: ReadonlySet<string> = new Set();

function isNarrowed(query: Query): boolean {
  return query.filters.length > 0 || (query.search ?? "") !== "";
}

const SUM_GAP_PX = 28;

function toggled(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

function useSumRoom() {
  const bar = useRef<HTMLElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const inline = useRef<HTMLSpanElement>(null);
  const [room, setRoom] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const footer = bar.current;
    const tail = end.current;
    if (footer === null || tail === null) return undefined;
    const measure = () => {
      const spare =
        footer.clientWidth - tail.offsetWidth + (inline.current?.offsetWidth ?? 0) - SUM_GAP_PX;
      setRoom((previous) => (previous === spare ? previous : spare));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(footer);
    observer.observe(tail);
    return () => observer.disconnect();
  }, []);
  return { bar, end, inline, room };
}

function LoadMore({
  rows,
  end,
  label,
}: {
  readonly rows: Rows;
  readonly end: boolean;
  readonly label: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {rows.more?.failed === true ? (
        <span role="alert" className="flex items-center gap-2 text-sm">
          <span className="text-destructive-foreground">{t(($) => $.list.moreFailed)}</span>
          <Button variant="outline" size="sm" onClick={rows.more.next}>
            {t(($) => $.states.server.action)}
          </Button>
        </span>
      ) : rows.more === undefined ? null : (
        <Button variant="ghost" size="sm" disabled={rows.more.pending} onClick={rows.more.next}>
          {t(($) => $.list.loadMore)}
        </Button>
      )}
      {rows.exhausted === true && end ? (
        <span data-slot="list-end" className="text-xs text-text-tertiary">
          {label ?? t(($) => $.list.endOfList)}
        </span>
      ) : null}
    </>
  );
}

function PageJump({
  to,
  disabled,
  onJump,
}: {
  readonly to: "first" | "last";
  readonly disabled: boolean;
  readonly onJump: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="max-sm:hidden"
      aria-label={to === "first" ? t(($) => $.list.firstPage) : t(($) => $.list.lastPage)}
      disabled={disabled}
      onClick={onJump}
    >
      <HugeiconsIcon
        icon={to === "first" ? ArrowLeftDoubleIcon : ArrowRightDoubleIcon}
        strokeWidth={1.5}
        className="rtl:rotate-180"
      />
    </Button>
  );
}

function Footer({
  model,
  rows,
  shown,
  sumColumn,
  sumOffset,
  sumAligned,
}: {
  readonly model: TableModel;
  readonly rows: Rows;
  readonly shown: number;
  readonly sumColumn: ColumnSpec | undefined;
  readonly sumOffset: number;
  readonly sumAligned: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { resource, state } = model;
  const { query } = state;
  const all = useQuery(countQuery(resource, { ...defaultQuery(resource.def), filters: [] }));
  const listing = useSettings().lists?.[resource.def.name];
  const router = useRouter();
  const searchOf = state.searchOf;
  const links =
    listing?.pager !== "links" || searchOf === undefined
      ? undefined
      : (next: Query) =>
          router.buildLocation({ to: ".", search: routeSearch(searchOf(next)) }).href;
  const moneyText = useMoneyText();
  const sum = useColumnSum(resource, (query.search ?? "") === "" ? sumColumn : undefined, query);
  const sumText =
    sum === undefined || sumColumn === undefined ? null : (
      <>
        <span className="text-xs text-text-tertiary">{t(($) => $.list.sum)}</span>
        <span className="text-sm font-medium text-text-strong tabular-nums">
          {moneyText(sumColumn.field, sum)}
        </span>
      </>
    );
  const { bar, end, inline, room } = useSumRoom();
  const aligned = sumAligned && (room === undefined || sumOffset <= room);
  const total = rows.total;
  const nouns = label.nouns(resource.def);
  const page = query.page.kind === "offset" ? query.page : undefined;
  const from = page === undefined ? 1 : (page.page - 1) * page.perPage + 1;
  const to =
    rows.partial === true && page !== undefined && total !== undefined
      ? Math.min(from + page.perPage - 1, total)
      : from + shown - 1;
  const pages = page === undefined || total === undefined ? 1 : Math.ceil(total / page.perPage);
  const jumps = pages >= MIN_PAGES_TO_JUMP && links === undefined;
  const period = periodField(resource.def);
  const unit = period === undefined ? undefined : periodUnit(period);
  const count =
    total === undefined
      ? undefined
      : isNarrowed(query) && all.data !== undefined && all.data !== total
        ? t(($) => $.list.countOf, { count: total, total: all.data, ...nouns })
        : unit === undefined
          ? t(($) => $.list.count, { count: total, ...nouns })
          : t(($) => $.list.periods, { count: total, unit });
  return (
    <footer
      ref={bar}
      data-slot="table-footer"
      className="relative flex h-(--table-footer-h) shrink-0 items-center gap-2 border-t border-border bg-background px-(--gutter)"
    >
      {rows.partial === true ? (
        <span className="flex min-w-0 items-center gap-2 text-sm text-text-secondary">
          <span className="tabular-nums">
            {t(($) => $.list.pageMatches, { count: rows.rows.length })}
          </span>
          <span className="truncate text-xs text-text-tertiary">{t(($) => $.list.pageOnly)}</span>
        </span>
      ) : (
        <span className="text-sm text-text-secondary tabular-nums">{count}</span>
      )}
      {sum === undefined || sumColumn === undefined || !aligned ? null : (
        <span
          className="absolute inset-y-0 flex items-center gap-1.5 pe-(--cell-px) max-lg:hidden"
          style={{ insetInlineEnd: `calc(100% - ${sumOffset}px)` }}
        >
          {sumText}
        </span>
      )}
      <span ref={end} className="ms-auto flex items-center gap-1">
        {sum === undefined || sumColumn === undefined || aligned ? null : (
          <span ref={inline} className="me-3 flex items-center gap-1.5 max-lg:hidden">
            {sumText}
          </span>
        )}
        <LoadMore rows={rows} end={listing?.paging === "more" && shown > 0} label={listing?.end} />
        {page === undefined || total === undefined || total === 0 || shown === 0 ? null : (
          <>
            <span className="me-1 text-xs text-text-secondary tabular-nums">
              {t(($) => $.list.range, {
                from: shown === 0 ? 0 : from,
                to: Math.max(from, to),
                total,
              })}
            </span>
            {rows.more === undefined ? (
              <>
                {jumps ? (
                  <PageJump
                    to="first"
                    disabled={page.page <= 1}
                    onJump={() => state.setQuery({ ...query, page: { ...page, page: 1 } })}
                  />
                ) : null}
                <PageTurner
                  back={page.page > 1}
                  next={to < total}
                  onTurn={(step) =>
                    state.setQuery({ ...query, page: { ...page, page: page.page + step } })
                  }
                  {...(links === undefined
                    ? {}
                    : {
                        previousLabel: t(($) => $.list.previous),
                        nextLabel: t(($) => $.list.next),
                        hrefs: {
                          previous: links({ ...query, page: { ...page, page: page.page - 1 } }),
                          next: links({ ...query, page: { ...page, page: page.page + 1 } }),
                        },
                      })}
                />
                {jumps ? (
                  <PageJump
                    to="last"
                    disabled={page.page >= pages}
                    onJump={() => state.setQuery({ ...query, page: { ...page, page: pages } })}
                  />
                ) : null}
              </>
            ) : null}
          </>
        )}
      </span>
    </footer>
  );
}

function EmptyLine({ model }: { readonly model: TableModel }): ReactElement {
  const { state, resource } = model;
  return (
    <ResourceEmpty
      def={resource.def}
      query={state.query}
      onClear={() => state.setQuery(defaultQuery(resource.def), { replace: true })}
      onFirstPage={() => {
        const page = state.query.page;
        if (page.kind === "offset") state.setQuery({ ...state.query, page: { ...page, page: 1 } });
      }}
    />
  );
}

function DroppedNotice({ model }: { readonly model: TableModel }): ReactElement | null {
  const { t } = useTranslation();
  const { state } = model;
  if (state.dropped.length === 0) return null;
  const searchKey = searchParam(model.resource, state.query, undefined);
  return (
    <div
      role="status"
      className="flex h-(--filter-row-h) shrink-0 items-center gap-2 border-b border-border px-(--gutter) text-sm text-text-secondary"
    >
      <span className="truncate">
        <span className="font-medium text-text-strong">{t(($) => $.list.dropped.title)}</span>{" "}
        {t(($) => $.list.dropped.description, {
          params: state.dropped
            .map((param) =>
              param === searchKey
                ? t(($) => $.list.droppedSearch)
                : droppedName(model, param, (field) => t(($) => $.list.droppedFilter, { field })),
            )
            .join(", "),
        })}
      </span>
      <Button variant="ghost" size="sm" className="ms-auto text-xs" onClick={state.dismissDropped}>
        {t(($) => $.list.dropped.action)}
      </Button>
    </div>
  );
}

const FILTER_PARAM = /^f\.(.+)\.[A-Za-z]+$/;

function droppedName(model: TableModel, param: string, named: (field: string) => string): string {
  const name = FILTER_PARAM.exec(param)?.[1];
  const column = model.available.find((candidate) => candidate.field.name === name);
  return column === undefined ? param : named(model.label(column));
}

const NAMES_WAIT_MS = 1500;

export interface ResourceTableProps {
  readonly model: TableModel;
  readonly activeId?: string;
  readonly onOpen?: (id: string) => void;
  readonly onOpenPage?: (id: string) => void;
  readonly rowActions?: (row: Row, focused: boolean) => ReactNode;
  readonly rowActionsWidth?: number;
  readonly rowHref?: (row: Row) => string | undefined;
  readonly beside?: string;
  readonly onReorder?: (row: Row, over: Row) => boolean;
}

export function ResourceTable(props: ResourceTableProps): ReactElement {
  return (
    <ListMetaScope value={props.model.rows.meta}>
      <TableBody {...props} />
    </ListMetaScope>
  );
}

interface ColumnsInput {
  readonly model: TableModel;
  readonly width: number;
  readonly lead: number;
  readonly phone: boolean;
  readonly editTarget: ReturnType<typeof useCellEditing>["target"];
  readonly rowActions: ResourceTableProps["rowActions"];
  readonly actionsWidth: number;
  readonly beside: string | undefined;
}

function useTableColumns({
  model,
  width,
  lead,
  phone,
  editTarget,
  rowActions,
  actionsWidth,
  beside,
}: ColumnsInput) {
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const hover = useMediaQuery(HOVER_QUERY);
  const { resource, settings, rows } = model;
  const { def } = resource;
  const settingsAll = useSettings();
  const updatable = usePermissions(resource).update.allowed;
  const pinned = useMemo(
    () =>
      desktop && model.explicit
        ? [...(settings.pinned ?? []), ...model.preferred]
        : settings.pinned,
    [desktop, model.explicit, model.preferred, settings.pinned],
  );
  const reserved = rowActions === undefined || hover ? 0 : actionsWidth;
  const editable = useCallback(
    (column: ColumnSpec) => editTarget(column) !== undefined,
    [editTarget],
  );
  const trailing = useCellActionLabels(resource);
  const cellActions = useMemo(
    () =>
      trailing === undefined
        ? undefined
        : (row: Row, field: FieldDef) =>
            trailing(field.name, row).length === 0 ? null : (
              <CellActions resource={resource} field={field} id={rowKey(def, row)} record={row} />
            ),
    [trailing, resource, def],
  );
  const { columns, layout, hidden, pending } = useColumnLayout({
    def,
    ...(trailing === undefined ? {} : { trailing }),
    ...(updatable ? { editable } : {}),
    candidates: visibleColumns(model),
    rows: rows.rows,
    stable: model.stable,
    keep: model.keep,
    fill: model.fill,
    ...(beside === undefined ? {} : { beside }),
    width: Math.max(0, width - reserved),
    tail: rowActions === undefined || !hover ? 0 : actionsWidth + FOCUS_ROOM_PX,
    lead,
    resized: settings.widths,
    ...(pinned === undefined ? {} : { pinned }),
    header: (column) =>
      settingsAll.fields?.[def.name]?.[column.field.name]?.header === false
        ? ""
        : model.label(column),
  });
  const { setCrowded } = model;
  const shown = rows.rows.length > 0 || rows.total === 0;
  useEffect(() => {
    if (rows.loading || !shown || width === 0) return undefined;
    const publish = () => setCrowded(phone ? [] : hidden);
    if (!pending) {
      publish();
      return undefined;
    }
    const timer = setTimeout(publish, NAMES_WAIT_MS);
    return () => clearTimeout(timer);
  }, [hidden, pending, phone, rows.loading, shown, width, setCrowded]);
  return { columns, layout, cellActions };
}

function useTableTree(model: TableModel, group: ColumnSpec | undefined) {
  const { resource, rows } = model;
  const { def } = resource;
  const settingsAll = useSettings();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(NO_GROUPS);
  const [closedGroups, setClosedGroups] = useState<ReadonlySet<string>>(NO_GROUPS);
  const tree = useMemo(
    () => treeRows(def, rows.rows, rows.total, collapsed),
    [def, rows.rows, rows.total, collapsed],
  );
  const ordered = tree?.rows ?? rows.rows;
  const cutoff = settingsAll.cutoffs?.[def.name];
  const nestedRows = useNestedRows(resource);
  const { nest } = nestedRows;
  const items: GroupItem[] = useMemo(
    () =>
      group === undefined
        ? nest(rankedRows(ordered, cutoff))
        : groupRows(ordered, group.read, group.field.enumValues ?? [], closedGroups),
    [group, ordered, closedGroups, cutoff, nest],
  );
  const treeSlot = useCallback(
    (row: Row): TreeSlot | undefined => {
      if (tree === undefined) return undefined;
      const id = rowKey(def, row);
      return {
        depth: tree.depth.get(id) ?? 0,
        children: tree.children.get(id) ?? 0,
        expanded: !collapsed.has(id),
        onToggle: () => setCollapsed((current) => toggled(current, id)),
      };
    },
    [tree, def, collapsed],
  );
  const toggleGroup = (key: string) => setClosedGroups((current) => toggled(current, key));
  return { ordered, items, treeSlot, nestedRows, closedGroups, toggleGroup };
}

function sumPlacement(
  columns: readonly ColumnSpec[],
  widths: Readonly<Record<string, number>>,
  start: number,
): { readonly column: ColumnSpec | undefined; readonly offset: number; readonly aligned: boolean } {
  const column = columns.find((item) => item.kind === "money" && item.id === item.field.name);
  const index = column === undefined ? -1 : columns.indexOf(column);
  const offset =
    start + columns.slice(0, index + 1).reduce((total, item) => total + (widths[item.id] ?? 0), 0);
  return {
    column,
    offset,
    aligned:
      column !== undefined &&
      sumUnderColumn(
        columns.map((item) => item.id),
        column.id,
      ),
  };
}

function TableError({
  model,
  error,
}: {
  readonly model: TableModel;
  readonly error: NonNullable<Rows["error"]>;
}): ReactElement {
  const label = useLabel();
  const { def } = model.resource;
  return (
    <ListError
      error={error}
      resourceLabel={label.resourceInline(def)}
      fieldLabel={(name) => {
        const field = def.fields.find((candidate) => candidate.name === name);
        return field === undefined ? undefined : label.field(def, field);
      }}
      onRetry={model.rows.retry}
      onReset={() => model.state.setQuery(defaultQuery(def), { replace: true })}
    />
  );
}

function TableBody({
  model,
  activeId,
  onOpen,
  onOpenPage,
  rowActions,
  rowActionsWidth,
  rowHref,
  beside,
  onReorder,
}: ResourceTableProps): ReactElement {
  const phone = useMediaQuery(PHONE_QUERY);
  const { resource, state, settings } = model;
  const { def } = resource;
  const selectable = useHasBulkActions(resource);
  const lead = leadWidth(selectable);
  const rows = model.rows;
  const skeleton = useDelayedVisibility(rows.loading);
  const [measure, measured] = useElementWidth<HTMLDivElement>(true);
  const deferred = useDeferredValue(measured);
  const width = Math.min(measured, deferred);
  const [scroll, setScroll] = useState(0);
  const actionsWidth = rowActionsWidth ?? ACTIONS_PX;
  const updatable = usePermissions(resource).update.allowed;
  const edit = useCellEditing(resource);
  const { columns, layout, cellActions } = useTableColumns({
    model,
    width,
    lead,
    phone,
    editTarget: edit.target,
    rowActions,
    actionsWidth,
    beside,
  });
  const group =
    columns.find((column) => column.id === settings.groupBy) ??
    model.available.find((column) => column.id === settings.groupBy);
  const { ordered, items, treeSlot, nestedRows, closedGroups, toggleGroup } = useTableTree(
    model,
    group,
  );
  const rowId = useCallback((row: Row) => rowKey(def, row), [def]);
  const sum = sumPlacement(columns, layout.widths, lead - scroll);
  const page = state.query.page.kind === "offset" ? state.query.page : undefined;
  const loading = skeleton || (rows.loading && rows.rows.length === 0);
  if (rows.error !== null && rows.error !== undefined) {
    return <TableError model={model} error={rows.error} />;
  }

  return (
    <div ref={measure} className="flex min-h-0 flex-1 flex-col">
      <DroppedNotice model={model} />
      <div className="relative flex min-h-0 flex-1 flex-col">
        {rows.stale ? <RefetchNotice onRetry={rows.retry} /> : null}
        {phone ? (
          <StackedRows
            def={def}
            columns={visibleColumns(model)}
            rows={ordered}
            loading={loading}
            empty={<EmptyLine model={model} />}
            rowId={rowId}
            label={model.label}
            {...(cellActions === undefined ? {} : { cellActions })}
            tree={treeSlot}
            {...(activeId === undefined ? {} : { activeId })}
            {...(rowHref === undefined ? {} : { rowHref })}
            {...(onOpen === undefined ? {} : { onOpen: (row: Row) => onOpen(rowKey(def, row)) })}
          />
        ) : (
          <Grid
            def={def}
            columns={columns}
            widths={layout.widths}
            spare={layout.spare}
            grows={layout.grows}
            items={items}
            {...nestedRows.grid}
            loading={loading}
            refreshing={rows.refreshing}
            offset={page === undefined ? 0 : (page.page - 1) * page.perPage}
            sort={state.query.sort}
            search={state.query.search}
            label={model.label}
            rowId={rowId}
            tree={treeSlot}
            selected={model.selected}
            onSelect={model.setSelected}
            selectable={selectable}
            onSort={(sort) =>
              state.setQuery({ ...state.query, sort: [sort], page: firstPage(state.query.page) })
            }
            onHide={(id) =>
              model.update({
                shown: columns.filter((column) => column.id !== id).map((column) => column.id),
              })
            }
            onResize={(id, next) => {
              const widths = { ...settings.widths };
              if (next === undefined) delete widths[id];
              else widths[id] = next;
              model.update({ widths });
            }}
            group={group}
            collapsedGroups={closedGroups}
            onToggleGroup={toggleGroup}
            empty={<EmptyLine model={model} />}
            activeId={activeId}
            rowActions={rowActions}
            {...(cellActions === undefined ? {} : { cellActions })}
            rowActionsWidth={actionsWidth}
            {...(onReorder === undefined ? {} : { onReorder })}
            {...(rowHref === undefined ? {} : { rowHref })}
            onOpen={onOpen === undefined ? undefined : (row) => onOpen(rowKey(def, row))}
            pages={onOpenPage !== undefined}
            onOpenPage={
              onOpenPage === undefined ? undefined : (row) => onOpenPage(rowKey(def, row))
            }
            onScroll={setScroll}
            {...(updatable ? { edit } : {})}
          />
        )}
      </div>
      <Footer
        model={model}
        rows={rows}
        shown={rows.rows.length}
        sumColumn={sum.column}
        sumOffset={sum.offset}
        sumAligned={sum.aligned}
      />
    </div>
  );
}
