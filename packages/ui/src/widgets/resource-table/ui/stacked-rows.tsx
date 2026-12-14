import type { FieldDef, ResourceDef } from "@admigo/core";
import { cn } from "cn";
import { useId, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Cell, TreeLead, useRecordName } from "@/entities/resource";
import type { TreeSlot } from "@/entities/resource";
import { fractionDigits } from "@/shared/lib";
import { useSettings } from "@/shared/config";
import { Skeleton } from "@/shared/ui/shadcn";
import type { ColumnSpec, Row } from "../model/columns";
import { opensPeek } from "../model/row-link";
import { rowDetails } from "../model/row-details";
import { rowFacts, stackPlan } from "../model/stack";
import { DetailsToggle, RowDetailsFacts } from "./row-details";

const SKELETON_ROWS = 8;

export interface StackedRowsProps {
  readonly def: ResourceDef;
  readonly columns: readonly ColumnSpec[];
  readonly rows: readonly Row[];
  readonly loading: boolean;
  readonly empty: ReactNode;
  readonly rowId: (row: Row) => string;
  readonly activeId?: string;
  readonly onOpen?: (row: Row) => void;
  readonly rowHref?: (row: Row) => string | undefined;
  readonly label: (column: ColumnSpec) => string;
  readonly tree?: (row: Row) => TreeSlot | undefined;
  readonly cellActions?: (row: Row, field: FieldDef) => ReactNode;
}

function Value({
  def,
  column,
  row,
  digits,
  actions,
}: {
  readonly def: ResourceDef;
  readonly column: ColumnSpec;
  readonly row: Row;
  readonly digits?: number;
  readonly actions?: ReactNode;
}): ReactElement {
  return (
    <span className="flex min-w-0 items-center gap-2 [&_a]:inline-flex [&_a]:min-h-6 [&_a]:items-center">
      {column.actions === true ? null : (
        <Cell
          def={def}
          field={column.field}
          record={row}
          value={column.read(row)}
          {...(digits === undefined ? {} : { digits })}
        />
      )}
      {actions}
    </span>
  );
}

function StackedRow({
  def,
  row,
  columns,
  active,
  href,
  onOpen,
  label,
  tree,
  digits,
  cellActions,
}: {
  readonly def: ResourceDef;
  readonly row: Row;
  readonly columns: readonly ColumnSpec[];
  readonly active: boolean;
  readonly href: string | undefined;
  readonly onOpen: (() => void) | undefined;
  readonly label: (column: ColumnSpec) => string;
  readonly tree: TreeSlot | undefined;
  readonly digits: ReadonlyMap<string, number | undefined>;
  readonly cellActions: ((row: Row, field: FieldDef) => ReactNode) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const plan = stackPlan(columns, def);
  const name = useRecordName(def, row) ?? "";
  const setting = useSettings().lists?.[def.name]?.rowDetails;
  const details = rowDetails(row, setting?.fields);
  const region = useId();
  const [open, setOpen] = useState(false);
  const shown = rowFacts(plan.facts, row);
  const body = (
    <>
      <span className="flex min-w-0 items-center justify-between gap-3">
        <span className="min-w-0 font-medium text-text-strong">
          {plan.title === undefined ? null : <Value def={def} column={plan.title} row={row} />}
        </span>
        {details === undefined ? null : (
          <DetailsToggle
            open={open}
            controls={region}
            label={t(($) => $.list.rowDetails, { row: name })}
            onToggle={() => setOpen((shown) => !shown)}
          />
        )}
        {plan.trailing === undefined ? null : (
          <span className="shrink-0 tabular-nums">
            <Value
              def={def}
              column={plan.trailing}
              row={row}
              actions={cellActions?.(row, plan.trailing.field)}
            />
          </span>
        )}
      </span>
      {[shown.filter(({ labeled }) => !labeled), shown.filter(({ labeled }) => labeled)].map(
        (group, index) =>
          group.length === 0 ? null : (
            <span
              key={index}
              className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-text-secondary"
            >
              {group.map(({ column, labeled }) => (
                <span key={column.id} className="flex min-w-0 items-center gap-1">
                  {labeled ? (
                    <span data-slot="stacked-fact-label" className="shrink-0 text-text-tertiary">
                      {label(column)}
                    </span>
                  ) : null}
                  <Value
                    def={def}
                    column={column}
                    row={row}
                    digits={digits.get(column.id)}
                    actions={cellActions?.(row, column.field)}
                  />
                </span>
              ))}
            </span>
          ),
      )}
    </>
  );
  const target = "absolute inset-0 z-0 outline-none focus-visible:focus-inset";
  return (
    <li
      data-slot="stacked-row"
      className={cn(
        "relative flex items-start border-b border-border-subtle transition-colors duration-instant hover:bg-fill-subtle",
        tree !== undefined && "gap-1.5 ps-(--gutter)",
        active && "bg-fill",
      )}
    >
      {tree === undefined ? null : (
        <span className="relative z-10 flex h-9 items-center">
          <TreeLead tree={tree} label={name} />
        </span>
      )}
      <div className="relative flex min-w-0 flex-1">
        {href === undefined ? (
          <button
            type="button"
            data-slot="stacked-row-link"
            aria-label={name}
            onClick={onOpen}
            className={cn(target, "cursor-pointer")}
          />
        ) : (
          <a
            href={href}
            data-slot="stacked-row-link"
            aria-label={name}
            onClick={(event) => {
              if (onOpen === undefined || !opensPeek(event)) return;
              event.preventDefault();
              onOpen();
            }}
            className={target}
          />
        )}
        <div
          className={cn(
            "pointer-events-none relative z-10 flex w-full min-w-0 flex-col gap-1 py-2 pe-(--gutter) text-start text-sm [&_a]:pointer-events-auto [&_button]:pointer-events-auto",
            tree === undefined && "ps-(--gutter)",
          )}
        >
          {body}
          {details !== undefined && open ? (
            <div id={region} data-slot="row-details" className="pt-1">
              <RowDetailsFacts name={name} value={details} />
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function StackedRows({
  def,
  columns,
  rows,
  loading,
  empty,
  rowId,
  activeId,
  onOpen,
  rowHref,
  label,
  tree,
  cellActions,
}: StackedRowsProps): ReactElement {
  if (loading)
    return (
      <ul data-slot="stacked-rows" aria-busy className="min-h-0 flex-1 overflow-y-auto">
        {Array.from({ length: SKELETON_ROWS }, (_, index) => (
          <li
            key={String(index)}
            className="flex flex-col gap-2 border-b border-border-subtle px-(--gutter) py-3"
          >
            <Skeleton className="h-3.5 w-40" />
            <Skeleton className="h-3 w-56" />
          </li>
        ))}
      </ul>
    );
  if (rows.length === 0) return <>{empty}</>;
  const digits = new Map(
    columns.map((column) => [
      column.id,
      column.kind === "number" ? fractionDigits(rows.map(column.read)) : undefined,
    ]),
  );
  return (
    <ul data-slot="stacked-rows" className="min-h-0 flex-1 overflow-y-auto">
      {rows.map((row) => {
        const id = rowId(row);
        return (
          <StackedRow
            key={id}
            def={def}
            row={row}
            columns={columns}
            active={id === activeId}
            href={rowHref?.(row)}
            onOpen={onOpen === undefined ? undefined : () => onOpen(row)}
            label={label}
            tree={tree?.(row)}
            digits={digits}
            cellActions={cellActions}
          />
        );
      })}
    </ul>
  );
}
