import type { BulkResult, FieldDef, Id } from "@admigo/core";
import { Image01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Cell, FieldChip, isBlank, recordId, useRecordName } from "@/entities/resource";
import { BulkActions, useHasBulkActions } from "@/features/edit-record";
import { useLabel } from "@/shared/i18n";
import { useSettings } from "@/shared/config";
import type { CardParts, GalleryCardSlot } from "@/shared/config";
import { Button, Checkbox, Skeleton } from "@/shared/ui/shadcn";
import { cardFacts } from "../model/facts";
import { useQuickEdit } from "../model/use-quick-edit";
import type { QuickEdit } from "../model/use-quick-edit";
import { coverUrl, pickFields, useViewContext, useViewRows } from "../model/use-view";
import type { ResourceViewProps, Row, ViewContext } from "../model/use-view";
import { QuickField } from "./quick-field";
import { MoreRows, ViewFrame } from "./view-frame";
import { FallbackImage } from "@/shared/ui/media";

export type { GalleryCardSlot } from "@/shared/config";

export interface GalleryViewProps extends ResourceViewProps {
  readonly fields?: readonly string[];
  readonly renderCard?: (card: GalleryCardSlot) => ReactNode;
  readonly selected?: readonly string[];
  readonly onSelectedChange?: (selected: readonly string[]) => void;
}

const FACTS = 2;
const SKELETON_CARDS = 8;
const GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] content-start gap-3 p-(--gutter) max-sm:grid-cols-2 max-sm:gap-2";

function GallerySkeleton(): ReactElement {
  return (
    <div className={GRID}>
      {Array.from({ length: SKELETON_CARDS }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="aspect-4/3 w-full rounded-lg" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}

interface CardLook {
  readonly facts: readonly FieldDef[];
  readonly badges: readonly FieldDef[];
  readonly image: FieldDef | undefined;
}

interface CardProps {
  readonly view: ViewContext;
  readonly row: Row;
  readonly look: CardLook;
  readonly edit: QuickEdit;
  readonly active: boolean;
  readonly selected: boolean;
  readonly selecting: boolean;
  readonly selectable: boolean;
  readonly onSelect: (selected: boolean) => void;
}

function cardLook(
  view: ViewContext,
  parts: CardParts | undefined,
  names?: readonly string[],
): CardLook {
  const { def, shape } = view;
  const image = parts?.image === undefined ? [] : pickFields(def, [parts.image], []);
  return {
    facts: pickFields(def, names ?? parts?.facts, cardFacts(def, shape, FACTS)),
    badges: pickFields(def, parts?.badges ?? [], []),
    image: image[0] ?? shape.image,
  };
}

function CardBadges({
  view,
  row,
  badges,
}: {
  readonly view: ViewContext;
  readonly row: Row;
  readonly badges: readonly FieldDef[];
}): ReactElement | null {
  const shown = badges.filter(
    (field) => !isBlank(field, row[field.name]) || field.emptyText !== undefined,
  );
  if (shown.length === 0) return null;
  return (
    <span
      data-slot="card-badges"
      className="absolute end-2 top-2 z-10 flex max-w-[calc(100%-3rem)] flex-col items-end gap-1"
    >
      {shown.map((field) => (
        <span
          key={field.name}
          className="flex h-6 max-w-full min-w-0 items-center rounded-md bg-background/90 px-1.5 text-xs shadow-edge"
        >
          <Cell def={view.def} field={field} record={row} />
        </span>
      ))}
    </span>
  );
}

function SlotCard({
  view,
  row,
  look,
  edit,
  index,
  selected,
  onSelect,
  render,
}: {
  readonly view: ViewContext;
  readonly row: Row;
  readonly index: number;
  readonly look: CardLook;
  readonly edit: QuickEdit;
  readonly selected: boolean;
  readonly onSelect: (selected: boolean) => void;
  readonly render: (card: GalleryCardSlot) => ReactNode;
}): ReactNode {
  const { t } = useTranslation();
  const id = view.idOf(row);
  const title = useRecordName(view.def, row) ?? t(($) => $.views.untitled);
  const value = (name: string): ReactNode => {
    const field = view.def.fields.find((candidate) => candidate.name === name);
    return field === undefined ? null : <Cell def={view.def} field={field} record={row} />;
  };
  return render({
    record: row,
    id,
    index,
    open: () => view.open(id),
    save: (values) => edit.patch(row, values),
    selected,
    select: onSelect,
    title,
    image: coverUrl(look.image, row, view.def.fields),
    facts: look.facts.map((field) => field.name),
    value,
  });
}

function GalleryCard({
  view,
  row,
  look,
  edit,
  active,
  selected,
  selecting,
  selectable,
  onSelect,
}: CardProps): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { def, shape } = view;
  const id = view.idOf(row);
  const title = useRecordName(def, row) ?? t(($) => $.views.untitled);
  const cover = coverUrl(look.image, row, def.fields);
  const badged = new Set(look.badges.map((field) => field.name));
  const status =
    shape.status === undefined || badged.has(shape.status.name) ? undefined : shape.status;
  return (
    <article
      data-slot="gallery-card"
      data-active={active ? "" : undefined}
      data-selected={selected ? "" : undefined}
      aria-busy={edit.busy(row)}
      className="group/card relative flex min-w-0 flex-col gap-3 rounded-lg border border-border-subtle bg-background p-3 shadow-edge transition-[border-color,box-shadow] duration-fast hover:border-border data-active:border-border-strong data-selected:border-primary data-selected:shadow-[0_0_0_1px_var(--primary)]"
    >
      <button
        type="button"
        aria-label={t(($) => $.views.open, { title })}
        onClick={() => view.open(id)}
        className="absolute inset-0 cursor-pointer rounded-lg outline-none focus-visible:focus-inset"
      />
      <div className="pointer-events-none relative aspect-4/3 w-full overflow-hidden rounded-md bg-fill-subtle">
        {cover === undefined ? (
          <span className="flex size-full flex-col items-center justify-center gap-1 text-text-tertiary">
            <HugeiconsIcon icon={Image01Icon} strokeWidth={1.5} className="size-5" />
            <span className="text-xs">{t(($) => $.views.gallery.noImage)}</span>
          </span>
        ) : (
          <FallbackImage
            src={cover}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-contain transition-transform duration-slow ease-out group-hover/card:scale-[1.02] motion-reduce:transition-none dark:brightness-90"
          />
        )}
        <CardBadges view={view} row={row} badges={look.badges} />
      </div>
      {selectable ? (
        <span
          className={cn(
            "absolute start-5 top-5 z-10 flex size-6 items-center justify-center rounded-md bg-background/90 shadow-edge transition-opacity duration-fast",
            selecting || selected
              ? "opacity-100"
              : "opacity-0 group-focus-within/card:opacity-100 group-hover/card:opacity-100",
          )}
        >
          <Checkbox
            checked={selected}
            onCheckedChange={(checked) => onSelect(checked === true)}
            aria-label={t(($) => $.views.gallery.select, { title })}
          />
        </span>
      ) : null}
      <div className="@container/facts pointer-events-none relative flex min-w-0 flex-col gap-1.5 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
        {shape.title === undefined ? (
          <span className="truncate text-sm font-medium text-text-strong">{title}</span>
        ) : (
          <QuickField def={def} field={shape.title} row={row} edit={edit}>
            <span className="truncate text-sm font-medium text-text-strong">{title}</span>
          </QuickField>
        )}
        <div
          data-slot="card-facts"
          className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 @max-[15rem]/facts:flex-col @max-[15rem]/facts:items-start"
        >
          {status === undefined ? null : (
            <QuickField def={def} field={status} row={row} edit={edit}>
              <Cell def={def} field={status} record={row} />
            </QuickField>
          )}
          {look.facts
            .filter((field) => !badged.has(field.name))
            .map((field) => (
              <FieldChip
                key={field.name}
                def={def}
                field={field}
                record={row}
                label={label.field(def, field)}
              />
            ))}
        </div>
      </div>
    </article>
  );
}

function SelectionBar({
  view,
  selected,
  onClear,
  onResult,
}: {
  readonly view: ViewContext;
  readonly selected: readonly Id[];
  readonly onClear: () => void;
  readonly onResult: (result: BulkResult) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot="view-selection"
      className="flex h-(--filter-row-h) shrink-0 items-center gap-2 border-b border-border px-(--gutter) text-sm transition-opacity duration-base starting:opacity-0"
    >
      <span className="font-medium text-text-strong tabular-nums">
        {t(($) => $.views.selection.count, { count: selected.length })}
      </span>
      <Button variant="ghost" size="sm" onClick={onClear}>
        {t(($) => $.views.selection.clear)}
      </Button>
      <span className="ms-auto flex items-center gap-1">
        <BulkActions
          resource={view.resource}
          selection={{ kind: "ids", ids: selected }}
          count={selected.length}
          onResult={onResult}
        />
      </span>
    </div>
  );
}

function GalleryBody({
  view,
  activeId,
  props,
}: {
  readonly view: ViewContext;
  readonly activeId?: string;
  readonly props: GalleryViewProps;
}) {
  const { t } = useTranslation();
  const label = useLabel();
  const rows = useViewRows(view.resource, view.query);
  const edit = useQuickEdit(view.resource);
  const [own, setOwn] = useState<readonly string[]>([]);
  const chosen = props.selected ?? own;
  const setChosen = (next: readonly string[]) => {
    if (props.selected === undefined) setOwn(next);
    props.onSelectedChange?.(next);
  };
  const ids = new Map(
    rows.rows.flatMap((row) => {
      const id = recordId(view.def, row);
      return id === undefined ? [] : [[String(id), id] as const];
    }),
  );
  const selected = new Map(
    chosen.flatMap((key) => {
      const id = ids.get(key);
      return id === undefined ? [] : [[key, id] as const];
    }),
  );
  const configured = useSettings().cards?.[view.def.name];
  const render = props.renderCard ?? (typeof configured === "function" ? configured : undefined);
  const look = cardLook(
    view,
    typeof configured === "object" ? configured : undefined,
    props.fields,
  );
  const selectable = useHasBulkActions(view.resource) || props.onSelectedChange !== undefined;
  const toggle = (row: Row, on: boolean) => {
    const id = view.idOf(row);
    setChosen(
      on ? [...chosen.filter((key) => key !== id), id] : chosen.filter((key) => key !== id),
    );
  };
  return (
    <ViewFrame
      view={view}
      rows={rows}
      label={t(($) => $.views.gallery.label, { resource: label.resource(view.def) })}
      slot="gallery-view"
      skeleton={<GallerySkeleton />}
    >
      {selected.size === 0 ? null : (
        <SelectionBar
          view={view}
          selected={[...selected.values()]}
          onClear={() => setChosen([])}
          onResult={(result) => {
            const done = new Set(result.succeeded.map(String));
            setChosen(chosen.filter((key) => !done.has(key)));
          }}
        />
      )}
      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
        <div role="list" className={GRID}>
          {rows.rows.map((raw, index) => {
            const row = edit.shown(raw);
            const id = view.idOf(row);
            return (
              <div role="listitem" key={id} className="min-w-0">
                {render === undefined ? (
                  <GalleryCard
                    view={view}
                    row={row}
                    look={look}
                    edit={edit}
                    active={activeId === id}
                    selected={selected.has(id)}
                    selecting={selected.size > 0}
                    selectable={selectable}
                    onSelect={(on) => toggle(row, on)}
                  />
                ) : (
                  <SlotCard
                    view={view}
                    row={row}
                    index={index}
                    look={look}
                    edit={edit}
                    selected={selected.has(id)}
                    onSelect={(on) => toggle(row, on)}
                    render={render}
                  />
                )}
              </div>
            );
          })}
        </div>
        <MoreRows rows={rows} />
      </div>
    </ViewFrame>
  );
}

export function GalleryView(props: GalleryViewProps): ReactElement | null {
  const view = useViewContext(props);
  if (view === undefined) return null;
  return (
    <GalleryBody
      key={view.def.name}
      view={view}
      props={props}
      {...(props.activeId === undefined ? {} : { activeId: props.activeId })}
    />
  );
}
