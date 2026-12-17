import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Query } from "@admigo/core";
import type { Announcements, UniqueIdentifier } from "@dnd-kit/core";
import type { SortingStrategy } from "@dnd-kit/sortable";
import { cn } from "cn";
import { useCallback, useId, useMemo, useState } from "react";
import type { KeyboardEvent, ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  canMove,
  Cell,
  FieldChip,
  isGallery,
  linkedTarget,
  ListItem,
  listShape,
  rowKey,
  useListSummaries,
  useRecordName,
  useRecordNames,
} from "@/entities/resource";
import { EmbeddedItemActions, EmbeddedItemAdd } from "@/features/edit-record";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { useNotify, useMediaQuery } from "@/shared/lib";
import { CountBadge } from "@/shared/ui/data";
import { useListErrorText } from "@/widgets/resource-table";
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
  KanbanVirtualList,
} from "@/shared/ui/reui";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Skeleton,
} from "@/shared/ui/shadcn";
import { arrangeColumn, cardRows } from "../model/board";
import type { BoardFact, Row } from "../model/board";
import { useBoard } from "../model/use-board";
import type { Board, BoardColumn } from "../model/use-board";

const CARD_ESTIMATE = 88;
const CARD_GAP = 6;
const OVERSCAN = 6;
const LOAD_AHEAD = 4;
const SKELETON_CARDS = 3;
const PHONE_CARDS = 5;
const STACKED_QUERY = "(width < 768px)";
const STILL: SortingStrategy = () => null;

export interface ResourceBoardProps {
  readonly resource: AdminResource;
  readonly query: Query;
  readonly field: FieldDef;
  readonly facts: readonly BoardFact[];
  readonly activeId?: string;
  readonly onOpen?: (id: string) => void;
  readonly onReset: () => void;
}

interface CardProps {
  readonly resource: AdminResource;
  readonly row: Row;
  readonly facts: readonly BoardFact[];
  readonly movable: boolean;
  readonly active: boolean;
  readonly onOpen: ((id: string) => void) | undefined;
}

const CARD_CLASS =
  "flex w-full flex-col gap-1.5 rounded-md border border-border-subtle bg-background p-2.5 text-start shadow-edge outline-none transition-[border-color,box-shadow] duration-fast focus-visible:focus-ring data-active:border-border-strong";
const CARD_ITEMS = 3;

function CardFacts({
  resource,
  row,
  facts,
}: {
  readonly resource: AdminResource;
  readonly row: Row;
  readonly facts: readonly BoardFact[];
}): ReactElement {
  const { def } = resource;
  const title = useRecordName(def, row) ?? "";
  const filled = facts.filter((fact) => {
    const value = fact.read(row);
    return (
      value !== null &&
      value !== undefined &&
      value !== "" &&
      !(Array.isArray(value) && value.length === 0)
    );
  });
  return (
    <>
      <span
        data-slot="board-title"
        className="line-clamp-3 min-w-0 text-sm font-medium break-words text-text-strong"
      >
        {title}
      </span>
      {filled.length === 0 ? null : (
        <div data-slot="board-facts" className="flex min-w-0 flex-col gap-1">
          {cardRows(filled).map((group) => (
            <div
              key={group.kind}
              data-slot="board-fact-row"
              data-row={group.kind}
              className={cn(
                "flex min-w-0 items-center gap-x-3",
                group.kind === "set"
                  ? "flex-wrap gap-y-1 [&_[data-slot=chips-cell]]:flex-wrap [&_[data-slot=field-chip]]:h-auto [&_[data-slot=field-chip]]:min-h-6"
                  : "flex-wrap gap-y-1",
              )}
            >
              {group.facts.map((fact) => (
                <FieldChip
                  key={fact.id}
                  def={def}
                  field={fact.field}
                  record={row}
                  label={fact.label}
                  value={fact.read(row)}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function CardItemList({
  resource,
  field,
  row,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly row: Row;
}): ReactElement | null {
  const { t } = useTranslation();
  const { def } = resource;
  const value = row[field.name];
  const items = useListSummaries(field, value);
  const raw = Array.isArray(value) ? value : [];
  const parentId = rowKey(def, row);
  const shown = items.slice(0, CARD_ITEMS);
  const rest = items.length - shown.length;
  return (
    <div data-slot="board-items" className="flex min-w-0 flex-col">
      <ul className="flex min-w-0 flex-col">
        {shown.map(({ key, summary }) => {
          const item: unknown = raw[key];
          return (
            <li
              key={key}
              className="flex min-h-7 min-w-0 items-center gap-1 border-t border-border-subtle text-xs first:border-t-0"
            >
              <ListItem def={def} field={field} summary={summary} />
              {isRecord(item) ? (
                <EmbeddedItemActions
                  resource={resource}
                  field={field}
                  parentId={parentId}
                  item={item}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-1">
        {rest > 0 ? (
          <span className="text-xs text-text-tertiary tabular-nums">
            {t(($) => $.board.moreItems, { count: rest })}
          </span>
        ) : null}
        <span className="ms-auto">
          <EmbeddedItemAdd resource={resource} field={field} parentId={parentId} items={value} />
        </span>
      </div>
    </div>
  );
}

function Card({ resource, row, facts, movable, active, onOpen }: CardProps): ReactElement {
  const { def } = resource;
  const admin = useAdmin();
  const id = rowKey(def, row);
  const linksRecords = (field: FieldDef) =>
    listShape(field) === "chips" && linkedTarget(admin, def, field) !== undefined;
  const itemFields = def.fields.filter(
    (field) => field.itemOperations !== undefined && !isGallery(field) && !linksRecords(field),
  );
  const open = {
    onClick: () => onOpen?.(id),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      onOpen?.(id);
    },
  };
  if (itemFields.length === 0) {
    return (
      <KanbanItem
        value={id}
        asHandle
        disabled={!movable}
        data-slot="board-card"
        data-active={active ? "" : undefined}
        aria-disabled={false}
        aria-roledescription={movable ? undefined : "card"}
        {...open}
        className={CARD_CLASS}
      >
        <CardFacts resource={resource} row={row} facts={facts} />
      </KanbanItem>
    );
  }
  const plain = facts.filter((fact) => !itemFields.includes(fact.field));
  return (
    <KanbanItem
      value={id}
      disabled={!movable}
      data-slot="board-card"
      data-active={active ? "" : undefined}
      role="group"
      tabIndex={-1}
      className={cn(CARD_CLASS, "has-[[data-slot=kanban-item-handle]:focus-visible]:focus-ring")}
    >
      <KanbanItemHandle
        role="button"
        tabIndex={0}
        cursor={movable}
        aria-roledescription={movable ? undefined : "card"}
        {...open}
        className="flex min-w-0 flex-col gap-1.5 outline-none"
      >
        <CardFacts resource={resource} row={row} facts={plain} />
      </KanbanItemHandle>
      {itemFields.map((field) => (
        <CardItemList key={field.name} resource={resource} field={field} row={row} />
      ))}
    </KanbanItem>
  );
}

function ColumnError({
  resource,
  error,
  onRetry,
  onReset,
}: {
  readonly resource: AdminResource;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly onReset: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { def } = resource;
  const text = useListErrorText(error, label.resourceInline(def), (name) => {
    const field = def.fields.find((candidate) => candidate.name === name);
    return field === undefined ? undefined : label.field(def, field);
  });
  return (
    <div className="flex flex-col items-start gap-1 px-2.5 py-2 text-sm text-text-secondary">
      <p>{text.title}</p>
      {text.description === undefined ? null : <p>{text.description}</p>}
      <Button
        variant="link"
        size="xs"
        className="h-auto px-0"
        onClick={text.retryable ? onRetry : onReset}
      >
        {text.retryable ? t(($) => $.states.server.action) : t(($) => $.list.resetView)}
      </Button>
    </div>
  );
}

function ColumnBody({
  resource,
  board,
  column,
  facts,
  activeId,
  onOpen,
  onReset,
  labelledBy,
}: {
  readonly resource: AdminResource;
  readonly board: Board;
  readonly column: BoardColumn;
  readonly facts: readonly BoardFact[];
  readonly activeId: string | undefined;
  readonly onOpen: ((id: string) => void) | undefined;
  readonly onReset: () => void;
  readonly labelledBy: string;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { def } = resource;
  const [unfolded, setUnfolded] = useState(false);
  const settings = useSettings().boardColumns?.[def.name];
  const arranged = arrangeColumn(column.rows, settings, unfolded);
  const rows = arranged.rows;
  const foldButton =
    arranged.folded === 0 ? null : (
      <Button
        variant="ghost"
        size="sm"
        data-slot="board-fold"
        className="mx-1.5 mb-1.5 shrink-0"
        onClick={() => setUnfolded(true)}
      >
        {settings?.fold?.label === undefined
          ? t(($) => $.board.folded, { count: arranged.folded })
          : `${settings.fold.label} · ${arranged.folded}`}
      </Button>
    );
  const { more, fetching, key } = column;
  const { loadMore } = board;
  const onEndReached = useCallback(() => {
    if (more && !fetching) loadMore(key);
  }, [more, fetching, loadMore, key]);
  const stacked = useMediaQuery(STACKED_QUERY);
  const [shownCount, setShownCount] = useState(PHONE_CARDS);
  return (
    <KanbanColumnContent value={column.key} strategy={STILL} className="min-h-0 flex-1 gap-0">
      {column.loading ? (
        <div className="flex flex-col gap-1.5 px-1.5 pb-1.5">
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <Skeleton key={index} className="h-16 rounded-md" />
          ))}
        </div>
      ) : column.error !== null && column.error !== undefined ? (
        <ColumnError
          resource={resource}
          error={column.error}
          onRetry={board.retry}
          onReset={onReset}
        />
      ) : rows.length === 0 && arranged.folded === 0 ? (
        <div className="px-1.5 pb-1.5">
          <p
            data-slot="board-empty"
            className="flex h-16 items-center justify-center rounded-md border border-dashed border-border text-sm text-text-tertiary"
          >
            {t(($) => $.board.empty, { resource: label.resourceInline(def) })}
          </p>
        </div>
      ) : stacked ? (
        <div className="flex flex-col gap-1.5 px-1.5 pb-1.5">
          <ul role="list" aria-labelledby={labelledBy} className="flex flex-col gap-1.5">
            {rows.slice(0, shownCount).map((row) => (
              <li key={rowKey(def, row)} className="flex flex-col">
                <Card
                  resource={resource}
                  row={row}
                  facts={facts}
                  movable={board.movable}
                  active={activeId === rowKey(def, row)}
                  onOpen={onOpen}
                />
              </li>
            ))}
          </ul>
          {shownCount < rows.length || more ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={fetching}
              onClick={() => {
                setShownCount((count) => count + PHONE_CARDS);
                if (shownCount + PHONE_CARDS >= rows.length) onEndReached();
              }}
            >
              {t(($) => $.views.loadMore)}
            </Button>
          ) : null}
        </div>
      ) : (
        <KanbanVirtualList
          items={rows}
          getKey={(row) => rowKey(def, row)}
          estimate={CARD_ESTIMATE}
          gap={CARD_GAP}
          overscan={OVERSCAN}
          endAhead={LOAD_AHEAD}
          onEndReached={onEndReached}
          role="list"
          aria-labelledby={labelledBy}
          className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5 [scrollbar-width:thin]"
          renderItem={(row) => (
            <Card
              resource={resource}
              row={row}
              facts={facts}
              movable={board.movable}
              active={activeId === rowKey(def, row)}
              onOpen={onOpen}
            />
          )}
        />
      )}
      {foldButton}
    </KanbanColumnContent>
  );
}

function ColumnSummary({
  resource,
  column,
}: {
  readonly resource: AdminResource;
  readonly column: BoardColumn;
}): ReactElement | null {
  const format = useFormat();
  const settings = useSettings().boardColumns?.[resource.def.name];
  const summary = settings?.summary;
  if (summary === undefined) return null;
  const count = arrangeColumn(column.rows, settings, true).summary ?? 0;
  if (count === 0) return null;
  return (
    <span
      data-slot="board-summary"
      title={summary.help}
      className="ms-auto shrink-0 text-xs text-text-secondary tabular-nums"
    >
      {format.number(count)} {summary.label}
    </span>
  );
}

function ColumnView(props: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly board: Board;
  readonly column: BoardColumn;
  readonly facts: readonly BoardFact[];
  readonly activeId: string | undefined;
  readonly onOpen: ((id: string) => void) | undefined;
  readonly onReset: () => void;
  readonly blocked: boolean;
}): ReactElement {
  const { resource, field, column } = props;
  const heading = useId();
  return (
    <KanbanColumn
      value={column.key}
      disabled={!props.board.movable || props.blocked}
      data-blocked={props.blocked ? "" : undefined}
      aria-disabled={props.blocked || undefined}
      data-slot="board-column"
      render={<section aria-labelledby={heading} />}
      className="flex min-h-0 min-w-0 flex-1 basis-0 flex-col md:min-w-68 max-md:h-auto max-md:flex-none rounded-lg bg-canvas transition-[background-color,box-shadow,opacity] duration-fast data-over:bg-fill-subtle data-over:shadow-[inset_0_0_0_1px_var(--border-strong)] data-blocked:opacity-50"
    >
      <header className="flex h-9 shrink-0 items-center gap-1.5 px-2.5">
        <h2 id={heading} className="min-w-0 truncate text-sm font-medium text-text-strong">
          <Cell def={resource.def} field={field} record={{}} value={column.value} />
        </h2>
        {column.count === undefined ? null : <CountBadge value={column.count} slot="board-count" />}
        <ColumnSummary resource={resource} column={column} />
      </header>
      <ColumnBody {...props} labelledBy={heading} />
    </KanbanColumn>
  );
}

function MoveConfirm({
  title,
  column,
  confirm,
  onConfirm,
  onClose,
}: {
  readonly title: string;
  readonly column: string;
  readonly confirm: string | undefined;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <AlertDialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(($) => $.board.moveTitle, { title, column })}</AlertDialogTitle>
          <AlertDialogDescription>{confirm}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t(($) => $.form.cancel)}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{t(($) => $.board.moveConfirm)}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function useBoardAnnouncements(
  titleOf: (id: UniqueIdentifier) => string,
  containerOf: (id: UniqueIdentifier) => string | undefined,
  columnOf: (key: string | undefined) => string,
): Announcements {
  const { t } = useTranslation();
  const at = (id: UniqueIdentifier) => ({ title: titleOf(id), column: columnOf(containerOf(id)) });
  const into = (active: UniqueIdentifier, over: UniqueIdentifier) => ({
    title: titleOf(active),
    column: columnOf(containerOf(over)),
  });
  return {
    onDragStart: ({ active }) => t(($) => $.board.picked, at(active.id)),
    onDragOver: ({ active, over }) =>
      over === null ? undefined : t(($) => $.board.over, into(active.id, over.id)),
    onDragEnd: ({ active, over }) =>
      over === null
        ? t(($) => $.board.canceled, at(active.id))
        : containerOf(over.id) === containerOf(active.id)
          ? t(($) => $.board.stayed, at(active.id))
          : t(($) => $.board.dropped, into(active.id, over.id)),
    onDragCancel: ({ active }) => t(($) => $.board.canceled, at(active.id)),
  };
}

export function ResourceBoard({
  resource,
  query,
  field,
  facts,
  activeId,
  onOpen,
  onReset,
}: ResourceBoardProps): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const notify = useNotify();
  const { def } = resource;
  const board = useBoard(resource, query, field);
  const [dragging, setDragging] = useState<Row | undefined>(undefined);
  const [asking, setAsking] = useState<{ readonly row: Row; readonly to: string } | undefined>(
    undefined,
  );
  const value = Object.fromEntries(board.columns.map((column) => [column.key, column.rows]));
  const idOf = (row: Row) => rowKey(def, row);
  const everyRow = useMemo(() => board.columns.flatMap((column) => column.rows), [board.columns]);
  const name = useRecordNames(def, everyRow);
  const rowOf = (id: unknown) => everyRow.find((row) => idOf(row) === String(id));
  const titleOf = (id: unknown) => {
    const row = rowOf(id);
    return row === undefined ? `#${String(id)}` : name(row);
  };
  const columnOf = (key: unknown) => {
    const found = board.columns.find((column) => column.key === String(key));
    return found === undefined ? String(key) : label.enumValue(def, field, found.value);
  };
  const send = (row: Row, to: string) => {
    const title = name(row);
    const column = columnOf(to);
    void board.move(row, to).then((outcome) => {
      if (outcome.ok) return;
      if (outcome.message === undefined) {
        notify.error(($) => $.board.moveFailed, { title, column });
      } else {
        notify.error(($) => $.board.moveFailedWith, { title, column, message: outcome.message });
      }
    });
  };
  const containerOf = (id: unknown) =>
    board.columns.find(
      (column) => column.key === String(id) || column.rows.some((row) => idOf(row) === String(id)),
    )?.key;
  const announcements = useBoardAnnouncements(titleOf, containerOf, columnOf);
  return (
    <div data-slot="board" className="flex min-h-0 flex-1 flex-col">
      {asking === undefined ? null : (
        <MoveConfirm
          title={name(asking.row)}
          column={columnOf(asking.to)}
          confirm={field.lifecycle?.confirm}
          onConfirm={() => {
            send(asking.row, asking.to);
            setAsking(undefined);
          }}
          onClose={() => setAsking(undefined)}
        />
      )}
      {board.movable ? null : (
        <p
          role="note"
          className="flex h-(--filter-row-h) shrink-0 items-center border-b border-border px-(--gutter) text-sm text-text-secondary"
        >
          {t(($) => $.board.readOnly, { resource: label.resourceInline(def) })}
        </p>
      )}
      <Kanban
        value={value}
        getItemValue={idOf}
        render={<section aria-label={t(($) => $.board.label, { resource: label.resource(def) })} />}
        data-scroll="sideways"
        className="flex min-h-0 flex-1 overflow-x-auto [scrollbar-width:thin] max-md:overflow-x-hidden max-md:overflow-y-auto"
        accessibility={{
          screenReaderInstructions: { draggable: t(($) => $.board.instructions) },
          announcements,
        }}
        onDragStart={(event) => setDragging(rowOf(event.active.id))}
        onDragEnd={() => setDragging(undefined)}
        onMove={({ event, activeContainer, overContainer }) => {
          if (activeContainer === overContainer) return;
          const row = rowOf(event.active.id);
          if (row === undefined) return;
          const title = titleOf(event.active.id);
          const column = columnOf(overContainer);
          if (!canMove(field, row, overContainer)) {
            notify.error(($) => $.board.notAllowed, { title, column });
            return;
          }
          if (field.lifecycle?.confirm !== undefined) {
            setAsking({ row, to: overContainer });
            return;
          }
          send(row, overContainer);
        }}
      >
        <KanbanBoard className="flex min-h-0 min-w-full flex-1 gap-2 p-(--gutter) pt-2 sm:grid-cols-none max-md:h-auto max-md:flex-none max-md:flex-col">
          {board.columns.map((column) => (
            <ColumnView
              key={column.key}
              resource={resource}
              field={field}
              board={board}
              column={column}
              facts={facts}
              activeId={activeId}
              onOpen={onOpen}
              onReset={onReset}
              blocked={dragging !== undefined && !canMove(field, dragging, column.key)}
            />
          ))}
        </KanbanBoard>
        <KanbanOverlay>
          {({ value: dragged }) => {
            const row = rowOf(dragged);
            return row === undefined ? null : (
              <div className="w-64 rounded-md shadow-pop">
                <Card
                  resource={resource}
                  row={row}
                  facts={facts}
                  movable
                  active={false}
                  onOpen={undefined}
                />
              </div>
            );
          }}
        </KanbanOverlay>
      </Kanban>
    </div>
  );
}
