import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  SortingAZ01Icon,
  SortingZA01Icon,
  ViewOffIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useRef } from "react";
import type { PointerEvent as ReactPointerEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FieldIcon, KIND_LIMITS } from "@/entities/resource";
import { useSettings } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";
import type { ColumnSpec } from "../model/columns";
import { takesSpare } from "../model/sizing";

export interface HeaderCellProps {
  readonly column: ColumnSpec;
  readonly resource: string;
  readonly label: string;
  readonly sort: "asc" | "desc" | undefined;
  readonly width: number;
  readonly sticky: boolean;
  readonly embedded?: boolean;
  readonly trail?: number;
  readonly grows?: boolean;
  readonly onSort: (dir: "asc" | "desc") => void;
  readonly onHide: (() => void) | undefined;
  readonly onResize: (width: number | undefined) => void;
}

const MIN_RESIZE = 64;

export function HeaderCell({
  column,
  resource,
  label,
  sort,
  width,
  sticky,
  embedded = false,
  trail,
  grows = false,
  onSort,
  onHide,
  onResize,
}: HeaderCellProps): ReactElement {
  const { t } = useTranslation();
  const { foreignZone, timeZone, zone } = useFormat();
  const { fields } = useSettings();
  const quiet = fields?.[resource]?.[column.field.name]?.header === false;
  const tooltip =
    foreignZone && column.field.type === "datetime"
      ? t(($) => $.list.zonedColumn, { label, zone: zone(timeZone) })
      : label;
  const start = useRef<{ x: number; width: number } | undefined>(undefined);
  const end = KIND_LIMITS[column.kind].end;
  const arrow = column.sortable ? (
    <HugeiconsIcon
      data-slot="sort-arrow"
      data-sorted={sort === undefined ? undefined : ""}
      aria-hidden
      icon={sort === "desc" ? ArrowDown01Icon : ArrowUp01Icon}
      strokeWidth={1.5}
      className={cn(
        "pointer-events-none absolute top-1/2 size-3 -translate-y-1/2 transition-opacity duration-fast",
        end ? "start-1.5" : "end-1.5",
        sort === undefined &&
          "opacity-0 group-hover/head:opacity-100 group-focus-visible/head:opacity-100",
      )}
    />
  ) : null;
  const drag = (event: ReactPointerEvent<HTMLSpanElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width };
  };
  const move = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (start.current === undefined) return;
    const direction = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    onResize(
      Math.max(
        MIN_RESIZE,
        Math.round(start.current.width + (event.clientX - start.current.x) * direction),
      ),
    );
  };
  const face = cn(
    "group/head relative flex h-full w-full min-w-0 flex-1 items-center gap-1.5 px-(--cell-px) outline-none focus-visible:focus-inset",
    end && "justify-end",
    column.sortable && (end ? "ps-5" : "pe-5"),
    sort !== undefined && "text-text-strong",
  );
  const heading = (
    <>
      {quiet ? null : <FieldIcon field={column.field} resource={resource} />}
      <span
        data-slot="header-label"
        className={cn("whitespace-nowrap", end && "text-end", quiet && "sr-only")}
        title={
          column.field.description === undefined
            ? tooltip
            : `${tooltip}: ${column.field.description}`
        }
      >
        {label}
      </span>
      {arrow}
    </>
  );
  const offers = column.sortable || onHide !== undefined || column.field.description !== undefined;
  const menu = !offers ? (
    <span className={face}>{heading}</span>
  ) : (
    <DropdownMenu>
      <DropdownMenuTrigger className={face}>{heading}</DropdownMenuTrigger>
      <DropdownMenuContent align={end ? "end" : "start"} className="w-56">
        {column.field.description === undefined ? null : (
          <p data-slot="column-description" className="px-2 py-1.5 text-xs text-text-secondary">
            {column.field.description}
          </p>
        )}
        {column.sortable && column.field.sortDirection !== "desc" ? (
          <DropdownMenuItem onClick={() => onSort("asc")}>
            <HugeiconsIcon icon={SortingAZ01Icon} strokeWidth={1.5} />
            {t(($) => $.list.sortAscending)}
          </DropdownMenuItem>
        ) : null}
        {column.sortable && column.field.sortDirection !== "asc" ? (
          <DropdownMenuItem onClick={() => onSort("desc")}>
            <HugeiconsIcon icon={SortingZA01Icon} strokeWidth={1.5} />
            {t(($) => $.list.sortDescending)}
          </DropdownMenuItem>
        ) : null}
        {column.sortable && onHide !== undefined ? <DropdownMenuSeparator /> : null}
        {onHide === undefined ? null : (
          <DropdownMenuItem onClick={onHide}>
            <HugeiconsIcon icon={ViewOffIcon} strokeWidth={1.5} />
            {t(($) => $.list.hideColumn)}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <th
      scope="col"
      data-col={column.id}
      data-floor={width <= KIND_LIMITS[column.kind].min ? "" : undefined}
      data-grows={grows || takesSpare(column.kind) ? "" : undefined}
      aria-sort={sort === undefined ? undefined : sort === "asc" ? "ascending" : "descending"}
      className={cn(
        "relative h-(--table-header-h) border-e border-b last:border-e-0 border-e-border-subtle border-b-border bg-canvas p-0 text-xs font-medium text-text-secondary transition-colors duration-instant",
        "hover:bg-[color-mix(in_oklab,var(--canvas),var(--text-strong)_5%)]",
        sticky && "sticky start-(--grid-lead) z-20",
        embedded && "border-e-0 bg-background",
      )}
    >
      {trail === undefined ? (
        menu
      ) : (
        <span className="flex h-full">
          {menu}
          <span aria-hidden data-reserved className="shrink-0" style={{ inlineSize: trail }} />
        </span>
      )}
      <span
        aria-hidden
        onPointerDown={drag}
        onPointerMove={move}
        onPointerUp={() => {
          start.current = undefined;
        }}
        onDoubleClick={() => onResize(undefined)}
        className="absolute inset-y-0 -end-1 z-10 w-2 cursor-col-resize in-[th:last-child]:end-0 after:absolute after:inset-y-1.5 after:start-1/2 after:w-px after:bg-transparent after:transition-colors hover:after:bg-border-strong"
      />
    </th>
  );
}
