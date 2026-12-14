import { isId } from "@admigo/core/primitives";
import type { AdminResource, ResourceDef } from "@admigo/core";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import type { ReactElement } from "react";
import { hasCustomCell, lineDef, rowKey } from "@/entities/resource";
import { EmbeddedItemToggles, useToggleChoices } from "@/features/edit-record";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { RowChildren } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { useElementWidth } from "@/shared/lib";
import { availableColumns, defaultColumnIds, pickColumns } from "../model/columns";
import type { ColumnSpec, Row } from "../model/columns";
import { useColumnLayout } from "../model/use-column-layout";
import type { GridProps } from "../model/grid";
import { withChildren } from "../model/grouping";
import type { GroupItem } from "../model/grouping";
import { Grid } from "./grid";

const SURFACE: LabelSurface = "list";
const KINDS = ["primary", "relation", "status", "money", "date", "datetime"] as const;
const NONE: ReadonlySet<string> = new Set();

export function RowsTable({
  resource,
  def: own,
  rows,
  loading = false,
  skeletonRows,
  columns: named,
}: {
  readonly resource: AdminResource;
  readonly def?: ResourceDef;
  readonly columns?: readonly string[];
  readonly rows: readonly Row[];
  readonly loading?: boolean;
  readonly skeletonRows?: number;
}): ReactElement {
  const label = useLabel();
  const settings = useSettings();
  const { statuses } = settings;
  const def = own ?? resource.def;
  const [measure, measured] = useElementWidth<HTMLDivElement>();
  const width = useDeferredValue(measured);
  const candidates = useMemo(() => {
    const columns = availableColumns(
      def,
      statuses,
      (field) => hasCustomCell(settings, def, field),
      settings.fields?.[def.name],
    );
    const ids = defaultColumnIds(def, columns);
    if (named !== undefined && named.length > 0) return pickColumns(columns, named);
    if (own !== undefined)
      return pickColumns(
        columns,
        own.fields.map((field) => field.name).filter((name) => name !== own.idField),
      );
    const picked = KINDS.flatMap((kind) => {
      const column = pickColumns(columns, ids).find((candidate) => candidate.kind === kind);
      return column === undefined ? [] : [column];
    });
    const unique = picked.filter(
      (column, index) => picked.findIndex((other) => other.id === column.id) === index,
    );
    return unique.filter(
      (column) => !(column.kind === "datetime" && unique.some((other) => other.kind === "date")),
    );
  }, [def, own, statuses, settings, named]);
  const header = useMemo(
    () => (column: ColumnSpec) => label.field(def, column.field, SURFACE),
    [label, def],
  );
  const { columns, layout } = useColumnLayout({
    def,
    candidates,
    rows,
    width,
    lead: 0,
    resized: {},
    header,
  });
  return (
    <div ref={measure} data-slot="preview-table" className="-mx-(--cell-px) flex min-w-0 flex-col">
      <Grid
        def={def}
        columns={columns}
        widths={layout.widths}
        spare={layout.spare}
        grows={layout.grows}
        items={rows.map((row) => ({ type: "row", row }))}
        loading={loading}
        refreshing={false}
        offset={0}
        sort={[]}
        label={header}
        rowId={(row) => rowKey(def, row)}
        tree={() => undefined}
        selected={NONE}
        onSelect={() => undefined}
        selectable={false}
        embedded
        onSort={() => undefined}
        onHide={undefined}
        onResize={() => undefined}
        group={undefined}
        collapsedGroups={NONE}
        onToggleGroup={() => undefined}
        empty={null}
        {...(skeletonRows === undefined ? {} : { skeletonRows })}
      />
    </div>
  );
}

export function withLines(def: ResourceDef, name: string): { readonly def?: ResourceDef } {
  const own = lineDef(def, name);
  return own === undefined ? {} : { def: own };
}

function useChildCount(def: ResourceDef, nesting: RowChildren | undefined): number | undefined {
  const field =
    nesting === undefined || nesting.resource !== undefined
      ? undefined
      : def.fields.find((candidate) => candidate.name === nesting.children);
  return useToggleChoices(field)?.length;
}

function ChildRows({
  resource,
  nesting,
  rows,
  parent,
}: {
  readonly resource: AdminResource;
  readonly nesting: RowChildren;
  readonly rows: readonly Row[];
  readonly parent: Row;
}): ReactElement {
  const admin = useAdmin();
  const { def } = resource;
  const field = def.fields.find((candidate) => candidate.name === nesting.children);
  const parentId = parent[def.idField];
  if (nesting.resource === undefined && field?.itemOperations?.toggle === true && isId(parentId))
    return (
      <EmbeddedItemToggles
        resource={resource}
        field={field}
        parentId={parentId}
        items={parent[field.name]}
      />
    );
  return (
    <RowsTable
      resource={admin.resource(nesting.resource ?? def.name)}
      {...(nesting.resource === undefined ? withLines(def, nesting.children) : {})}
      rows={rows}
    />
  );
}

export interface NestedRows {
  readonly nest: (items: readonly GroupItem[]) => GroupItem[];
  readonly grid: Pick<GridProps, "renderChildren" | "onToggleRow">;
}

export function useNestedRows(resource: AdminResource): NestedRows {
  const { def } = resource;
  const nesting = useSettings().rows?.[def.name];
  const childCount = useChildCount(def, nesting);
  const [openRows, setOpenRows] = useState<ReadonlySet<string>>(NONE);
  const children = nesting?.children;
  const { idField } = def;
  const nest = useCallback(
    (items: readonly GroupItem[]) =>
      withChildren(items, children, openRows, (row) => String(row[idField]), childCount),
    [children, openRows, idField, childCount],
  );
  if (nesting === undefined) return { nest, grid: {} };
  return {
    nest,
    grid: {
      renderChildren: (rows, parent) => (
        <ChildRows resource={resource} nesting={nesting} rows={rows} parent={parent} />
      ),
      onToggleRow: (row) =>
        setOpenRows((current) => {
          const key = String(row[idField]);
          const next = new Set(current);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        }),
    },
  };
}
