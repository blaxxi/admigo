import { isEmptyValue } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { memo, useMemo } from "react";
import type { MouseEvent, ReactElement, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { InlineEditor, inlineEditable } from "@/features/edit-record";
import { Cell, useTimedTemplates } from "@/entities/resource";
import { buttonVariants, Checkbox, Spinner } from "@/shared/ui/shadcn";
import { SortableRow } from "@/shared/ui/reui";
import type { Row } from "../model/columns";
import type { GroupItem } from "../model/grouping";
import type { CellState, EditingCell } from "../model/use-cell-editing";
import { opensPeek } from "../model/row-link";
import { rowDetails } from "../model/row-details";
import type { ColumnPlan, RowShared } from "../model/grid";
import { RowDragHandle } from "./row-drag";
import { DetailsToggle } from "./row-details";

export const CELL =
  "h-(--row-h) overflow-hidden [&_[data-slot=chip]]:align-top [&_[data-slot=status-text]]:align-top [&_[data-slot=tag]]:align-top border-e border-b last:border-e-0 border-border-subtle bg-background px-(--cell-px) text-sm whitespace-nowrap text-text shadow-[inset_0_var(--row-ring)_0_0_var(--ring),inset_0_calc(var(--row-ring)*-1)_0_0_var(--ring),inset_0_0_0_100vmax_var(--row-tint)] transition-shadow duration-instant ease-out first:shadow-[inset_var(--row-accent)_0_0_0_var(--primary),inset_var(--row-ring)_0_0_0_var(--ring),inset_0_var(--row-ring)_0_0_var(--ring),inset_0_calc(var(--row-ring)*-1)_0_0_var(--ring),inset_0_0_0_100vmax_var(--row-tint)] last:shadow-[inset_calc(var(--row-ring)*-1)_0_0_0_var(--ring),inset_0_var(--row-ring)_0_0_var(--ring),inset_0_calc(var(--row-ring)*-1)_0_0_var(--ring),inset_0_0_0_100vmax_var(--row-tint)]";
const ROW =
  "group/row outline-none [--row-accent:0px] [--row-ring:0px] [--row-tint:transparent] hover:[--row-tint:var(--fill-subtle)] focus-visible:[--row-ring:2px] data-active:[--row-tint:var(--fill)] aria-selected:[--row-tint:var(--fill-selected)]";
const ROW_TONES =
  "data-[tone=accent]:[--row-accent:2px] rtl:data-[tone=accent]:[--row-accent:-2px] data-[tone=highlight]:[--row-tint:var(--fill-subtle)] data-[tone=highlight]:*:font-medium data-[tone=highlight]:*:text-text-strong data-[tone=positive]:*:text-success-foreground data-[tone=warning]:*:text-warning-foreground data-[tone=danger]:*:text-destructive-foreground data-[tone=muted]:*:text-text-tertiary data-[tone=muted]:[--text-strong:var(--text-tertiary)] data-[tone=muted]:[--text:var(--text-tertiary)] data-[tone=muted]:[--text-secondary:var(--text-tertiary)] data-[tone=muted]:[--foreground:var(--text-tertiary)] data-[tone=muted]:[--muted-foreground:var(--text-tertiary)] data-[fill=danger]:[--row-tint:color-mix(in_oklab,var(--destructive)_8%,transparent)] data-[fill=warning]:[--row-tint:color-mix(in_oklab,var(--warning)_10%,transparent)] data-[fill=positive]:[--row-tint:color-mix(in_oklab,var(--success)_8%,transparent)] data-[fill=accent]:[--row-tint:color-mix(in_oklab,var(--primary)_8%,transparent)] data-[fill=highlight]:[--row-tint:var(--fill-subtle)] data-[fill=muted]:[--row-tint:var(--fill-subtle)]";
const OVERLAY =
  "absolute inset-y-0 end-0 z-20 flex items-center justify-end bg-background ps-0.5 pe-1 opacity-0 shadow-[inset_0_0_0_100vmax_var(--row-tint)] transition-[opacity,box-shadow] duration-instant ease-out group-hover/row:opacity-100 group-focus-visible/row:opacity-100 group-has-focus-visible/row:opacity-100 has-aria-expanded:opacity-100 pointer-coarse:opacity-100 before:pointer-events-none before:absolute before:inset-y-0 before:-start-6 before:w-6 before:bg-background before:shadow-[inset_0_0_0_100vmax_var(--row-tint)] before:mask-l-from-0% before:mask-l-to-100% rtl:before:mask-r-from-0% rtl:before:mask-r-to-100%";
export const QUIET_CHECKBOX = "hover:not-data-checked:not-data-indeterminate:border-text-tertiary";

export type RowItem = Extract<GroupItem, { type: "row" }>;

export interface GridRowProps {
  readonly shared: RowShared;
  readonly item: RowItem;
  readonly position: number;
  readonly id: string;
  readonly checked: boolean;
  readonly pickable: boolean;
  readonly focused: boolean;
  readonly active: boolean;
  readonly detailsOpen: boolean;
  readonly shown: Row;
  readonly editing: EditingCell | undefined;
  readonly issue: string | undefined;
  readonly states: ReadonlyMap<string, CellState> | undefined;
  readonly index?: number;
  readonly measure?: Ref<HTMLTableRowElement>;
}

function ActionCell({
  actions,
  only,
  end,
  open,
  children,
}: {
  readonly actions: ReactNode;
  readonly only: boolean;
  readonly end: boolean;
  readonly open?: (() => void) | undefined;
  readonly children: ReactElement;
}): ReactNode {
  if (open !== undefined)
    return (
      <button
        type="button"
        data-slot="cell-open"
        className={cn(
          buttonVariants({ variant: "outline", size: "xs" }),
          "relative z-10 shrink-0 whitespace-nowrap",
        )}
        onClick={(event) => {
          event.stopPropagation();
          open();
        }}
      >
        {children}
      </button>
    );
  if (actions === null || actions === undefined || actions === false) return children;
  if (only) return actions;
  return (
    <span
      data-slot="cell-actions"
      className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1", end && "justify-end")}
    >
      <span className="max-w-full shrink-0 truncate has-[>[data-slot=cell-empty]:only-child]:contents">
        {children}
      </span>
      {actions}
    </span>
  );
}

function Trailing({
  trail,
  children,
}: {
  readonly trail: number;
  readonly children: ReactNode;
}): ReactNode {
  if (trail === 0) return children;
  return (
    <span className="flex min-w-0 items-center">
      <span className="block min-w-0 flex-1">{children}</span>
      <span aria-hidden data-reserved className="shrink-0" style={{ inlineSize: trail }} />
    </span>
  );
}

function RowLink({
  href,
  label,
  onOpen,
}: {
  readonly href: string | undefined;
  readonly label: string;
  readonly onOpen: ((event: MouseEvent) => void) | undefined;
}): ReactElement | null {
  if (href === undefined) return null;
  return (
    <a
      href={href}
      tabIndex={-1}
      aria-label={label}
      data-slot="row-link"
      onClick={(event) => {
        event.stopPropagation();
        if (!opensPeek(event)) return;
        event.preventDefault();
        onOpen?.(event);
      }}
      className="absolute inset-0 z-0 outline-none"
    />
  );
}

function RowLead({
  item,
  onToggle,
}: {
  readonly item: RowItem;
  readonly onToggle: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (item.expand !== undefined) {
    return (
      <button
        type="button"
        data-slot="row-expand"
        aria-expanded={item.expand.open}
        aria-label={t(($) => $.list.showChildren, { count: item.expand.count })}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
        className="pointer-events-auto relative -ms-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-icon outline-none transition-colors duration-fast before:absolute before:-inset-1 hover:bg-fill-subtle focus-visible:focus-ring"
      >
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          strokeWidth={1.5}
          data-slot="chevron"
          className={cn(
            "size-3 transition-transform duration-fast rtl:-scale-x-100",
            item.expand.open && "rotate-90",
          )}
        />
      </button>
    );
  }
  if (item.rank === undefined) return null;
  return (
    <span data-slot="row-rank" className="min-w-4 shrink-0 text-xs text-text-tertiary tabular-nums">
      {item.rank}
    </span>
  );
}

function SelectCell({
  checked,
  label,
  selectable,
  edge,
  onChange,
}: {
  readonly checked: boolean;
  readonly label: string;
  readonly selectable: boolean;
  readonly edge: boolean;
  readonly onChange: (checked: boolean) => void;
}): ReactElement {
  return (
    <td className={cn(CELL, "sticky start-0 z-10 px-0", edge && "border-e-0")}>
      {selectable ? (
        <span className="flex h-full items-center justify-center">
          <Checkbox
            checked={checked}
            aria-label={label}
            tabIndex={-1}
            className={QUIET_CHECKBOX}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={(next) => onChange(next)}
          />
        </span>
      ) : null}
    </td>
  );
}

function RowActionsOverlay({
  shared,
  row,
  focused,
  covers,
  lastActs,
}: {
  readonly shared: RowShared;
  readonly row: Row;
  readonly focused: boolean;
  readonly covers: boolean;
  readonly lastActs: boolean;
}): ReactElement {
  return (
    <span
      data-slot="row-actions-overlay"
      data-reserved
      data-covers={covers ? "" : undefined}
      style={covers ? undefined : { inlineSize: shared.trail }}
      className={cn(OVERLAY, covers && "start-0", (covers || lastActs) && "before:hidden")}
    >
      {shared.reorder ? <RowDragHandle title={shared.rowName(row)} tabbable={focused} /> : null}
      {shared.rowActions?.(row, focused)}
    </span>
  );
}

function CellMarks({
  reason,
  saving,
  error,
}: {
  readonly reason: string | undefined;
  readonly saving: boolean;
  readonly error: string | undefined;
}): ReactElement {
  return (
    <>
      {reason === undefined ? null : (
        <span data-slot="cell-locked-reason" className="sr-only">
          {reason}
        </span>
      )}
      {saving ? (
        <span
          data-slot="cell-saving"
          className="pointer-events-none absolute inset-y-0 end-1 z-20 flex items-center"
        >
          <Spinner aria-hidden className="size-3.5 text-icon" />
        </span>
      ) : null}
      {error === undefined ? null : (
        <span
          data-slot="inline-error"
          className="absolute start-0 top-full z-40 mt-0.5 w-max max-w-72 rounded-md bg-background px-2 py-1 text-start text-xs whitespace-normal text-destructive shadow-pop"
        >
          {error}
        </span>
      )}
    </>
  );
}

interface GridCellProps {
  readonly shared: RowShared;
  readonly item: RowItem;
  readonly plan: ColumnPlan;
  readonly shown: Row;
  readonly focused: boolean;
  readonly editing: EditingCell | undefined;
  readonly issue: string | undefined;
  readonly status: CellState | undefined;
  readonly href: string | undefined;
  readonly name: string;
  readonly tree: ReturnType<RowShared["tree"]>;
  readonly lead: boolean;
  readonly detailsToggle: ReactNode;
  readonly fill: ReturnType<typeof useTimedTemplates>["fill"];
}

function GridCell({
  shared,
  item,
  plan: { column, place, end, target },
  shown,
  focused,
  editing,
  issue,
  status,
  href,
  name,
  tree,
  lead,
  detailsToggle,
  fill,
}: GridCellProps): ReactElement {
  const { def, lastColumn, trail, embedded, events } = shared;
  const row = item.row;
  const goal = inlineEditable(target, shown) ? target : undefined;
  const locked = target !== undefined && goal === undefined;
  const reason =
    locked && column.field.disabledReason !== undefined
      ? fill(column.field.disabledReason, shown, { def })
      : undefined;
  const editingHere = goal !== undefined && editing?.columnId === column.id;
  const lifted = editingHere || status?.error !== undefined;
  const value = column.read(shown);
  const explains = place !== 0 && reason !== undefined && reason !== "" && isEmptyValue(value);
  const last = column.id === lastColumn;
  const face = (
    <Cell
      def={def}
      field={column.field}
      record={shown}
      value={value}
      tree={place === 0 ? tree : undefined}
      locale={column.locale}
      term={place === 0 ? shared.search : undefined}
      digits={shared.digits.get(column.id)}
    />
  );
  return (
    <td
      key={column.id}
      data-col={column.id}
      data-editable={goal === undefined ? undefined : ""}
      title={reason}
      tabIndex={shared.editable ? -1 : undefined}
      aria-readonly={shared.editable && goal === undefined ? true : undefined}
      aria-invalid={status?.error === undefined ? undefined : true}
      aria-busy={status?.saving === true ? true : undefined}
      onKeyDown={
        shared.editable ? (event) => events.cellKeyDown(event, row, column, goal) : undefined
      }
      onDoubleClick={
        goal === undefined || editingHere ? undefined : () => events.begin(row, column, goal)
      }
      className={cn(
        CELL,
        "group/cell",
        shared.editable && "outline-none focus-visible:focus-inset",
        end && "text-end",
        place === 0 && href !== undefined && embedded && "relative",
        place === 0 && !embedded && "sticky start-(--grid-lead) z-10",
        embedded && "border-e-0",
        last && trail > 0 && (place !== 0 || embedded) && "relative",
        lifted && "relative z-30 overflow-visible",
      )}
    >
      {last && shared.rowActions !== undefined && !shared.pinnedActions && editing === undefined ? (
        <RowActionsOverlay
          shared={shared}
          row={row}
          focused={focused}
          covers={shared.covers}
          lastActs={shared.lastActs}
        />
      ) : null}
      <Trailing trail={last ? shared.pad : 0}>
        {place === 0 ? (
          <RowLink
            href={href}
            label={name}
            onOpen={shared.clickable ? (event) => events.open(row, event) : undefined}
          />
        ) : null}
        {place === 0 && shared.rowHref !== undefined ? (
          <span
            className={cn(
              "pointer-events-none relative z-10 min-w-0 [&_a]:pointer-events-auto [&_button]:pointer-events-auto",
              lead ? "flex items-center gap-2" : "block",
            )}
          >
            <RowLead item={item} onToggle={() => events.toggleRow(row)} />
            {detailsToggle}
            {face}
          </span>
        ) : place === 0 && lead ? (
          <span className="flex min-w-0 items-center gap-2">
            <RowLead item={item} onToggle={() => events.toggleRow(row)} />
            {detailsToggle}
            {face}
          </span>
        ) : (
          <ActionCell
            actions={place === 0 ? null : shared.cellActions?.(row, column.field)}
            only={column.actions === true}
            end={end}
            open={shared.cellOpen?.(row, column.field)}
          >
            {explains ? (
              <span data-slot="cell-locked-text" className="block truncate text-text-tertiary">
                {reason}
              </span>
            ) : (
              face
            )}
          </ActionCell>
        )}
      </Trailing>
      <CellMarks
        reason={reason === undefined || reason === "" || explains ? undefined : reason}
        saving={status?.saving === true}
        error={editingHere ? undefined : status?.error}
      />
      {editingHere ? (
        <InlineEditor
          def={def}
          field={goal.field}
          value={goal.read(shown)}
          {...(goal.locale === undefined ? {} : { locale: goal.locale })}
          {...(editing.initialText === undefined ? {} : { initialText: editing.initialText })}
          {...(issue === undefined ? {} : { error: issue })}
          onCommit={(next, refocus) => events.commit(row, column, next, refocus)}
          onCancel={() => events.cancel(row, column)}
          onTab={(back, next) => events.tab(row, column, back, next)}
        />
      ) : null}
    </td>
  );
}

export const GridRow = memo(function GridRow({
  shared,
  item,
  position,
  id,
  checked,
  pickable,
  focused,
  active,
  detailsOpen,
  shown,
  editing,
  issue,
  states,
  index,
  measure,
}: GridRowProps): ReactElement {
  const { t } = useTranslation();
  const { plans, trail, embedded, events } = shared;
  const row = item.row;
  const { fill } = useTimedTemplates(shared.reasons);
  const rowTones = shared.listSettings?.rowTones;
  const tone = useMemo(
    () => rowTones?.find((rule) => evaluateRule(rule.when, { ...row })),
    [rowTones, row],
  );
  const detailFields = shared.listSettings?.rowDetails?.fields;
  const details = useMemo(() => rowDetails(row, detailFields), [row, detailFields]);
  const name = shared.rowName(row);
  const href = shared.rowHref?.(row);
  const tree = shared.tree(row);
  const region = `${shared.detailsBase}-${id}`;
  const detailsToggle =
    details === undefined ? null : (
      <DetailsToggle
        open={detailsOpen}
        controls={region}
        label={t(($) => $.list.rowDetails, { row: name })}
        onToggle={() => events.flip(id)}
      />
    );
  const lead = item.rank !== undefined || item.expand !== undefined || details !== undefined;
  const element = (
    <tr
      ref={measure}
      data-slot="row"
      data-row-id={id}
      data-index={index}
      aria-rowindex={index === undefined ? undefined : index + 2}
      data-openable={shared.openable ? "" : undefined}
      data-active={active ? "" : undefined}
      data-tone={tone?.fill === true ? undefined : tone?.tone}
      data-fill={tone?.fill === true ? tone.tone : undefined}
      aria-selected={pickable ? checked : undefined}
      tabIndex={focused ? 0 : -1}
      onFocus={() => events.rowFocus(position)}
      onKeyDown={(event) => events.rowKeyDown(event, position)}
      onClick={(event) => events.rowClick(event, row)}
      className={cn(ROW, ROW_TONES, shared.clickable && "cursor-default")}
    >
      {embedded ? null : (
        <SelectCell
          checked={checked}
          label={t(($) => $.list.selectRow, { row: shared.offset + position + 1 })}
          selectable={pickable}
          edge={!shared.selectable}
          onChange={(on) => events.toggle(id, on)}
        />
      )}
      {plans.map((plan) => (
        <GridCell
          key={plan.column.id}
          shared={shared}
          item={item}
          plan={plan}
          shown={shown}
          focused={focused}
          editing={editing}
          issue={issue}
          status={states?.get(plan.column.id)}
          href={href}
          name={name}
          tree={tree}
          lead={lead}
          detailsToggle={detailsToggle}
          fill={fill}
        />
      ))}
      {shared.pinnedActions && editing === undefined ? (
        <td className="sticky end-0 z-20 w-0 border-0 p-0">
          <span
            data-slot="row-actions-overlay"
            data-reserved
            style={{ inlineSize: trail }}
            className={OVERLAY}
          >
            {shared.reorder ? <RowDragHandle title={name} tabbable={focused} /> : null}
            {shared.rowActions?.(row, focused)}
          </span>
        </td>
      ) : null}
    </tr>
  );
  if (!shared.reorder || shared.rowActions === undefined) return element;
  return <SortableRow id={id}>{element}</SortableRow>;
});
