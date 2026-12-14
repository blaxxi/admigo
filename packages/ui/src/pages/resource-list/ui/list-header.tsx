import type { AdminResource, BulkResult, BulkSelection, Id } from "@admigo/core";
import { Cancel01Icon, SidebarLeftIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { FilterBar, ListFilters, useHasFilters } from "@/features/filter-list";
import type { Crowding } from "@/features/filter-list";
import { activeView, firstPage, ListedRelation, listQuery, rowKey } from "@/entities/resource";
import { BulkActions } from "@/features/edit-record";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import { useElementWidth } from "@/shared/lib";
import { Button } from "@/shared/ui/shadcn";
import type { FacetState } from "../model/use-facet";
import { BulkBar, ListActions } from "@/widgets/resource-table";
import type { LayoutChoice, TableModel } from "@/widgets/resource-table";
import { labelsNeed, startSpare } from "../model/view-fit";
import { ViewTabs } from "./view-tabs";

const SURFACE: LabelSurface = "filter";

const ROOMY_TOOLBAR_PX = 832;

function Selection({ model }: { readonly model: TableModel }): ReactElement {
  const { t } = useTranslation();
  const { resource, state } = model;
  const { def } = resource;
  const [matching, setMatching] = useState(false);
  const page = useQuery(listQuery(resource, state.query));
  const pageIds = (page.data?.items ?? []).map((row) => rowKey(def, row));
  const total = page.data?.total;
  const fullPage = pageIds.length > 0 && pageIds.every((id) => model.selected.has(id));
  const all = matching && fullPage && total !== undefined;
  const offer =
    !all && fullPage && resource.capabilities().selectAllMatching && (total ?? 0) > pageIds.length;
  const selection: BulkSelection = all
    ? { kind: "query", query: state.query, except: [] }
    : { kind: "ids", ids: selectedIds(def, model.selected) };
  return (
    <BulkBar model={model} count={all ? total : undefined}>
      {offer && total !== undefined ? (
        <Button variant="link" size="sm" onClick={() => setMatching(true)}>
          {t(($) => $.list.selectAllMatching, { count: total })}
        </Button>
      ) : null}
      <BulkActions
        resource={resource}
        selection={selection}
        count={all ? total : model.selected.size}
        onResult={(result) => {
          setMatching(false);
          model.setSelected(keptIds(model.selected, result));
        }}
      />
    </BulkBar>
  );
}

function FacetChip({
  facet,
  onClear,
}: {
  readonly facet: FacetState;
  readonly onClear: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  if (facet.selected === undefined) return null;
  const name = label.resourceInline(facet.facet.target.def);
  return (
    <span
      data-slot="facet-chip"
      className="inline-flex h-(--control-h) shrink-0 items-center gap-1 rounded-md bg-fill-subtle ps-2 text-sm text-text shadow-[inset_0_0_0_1px_var(--border)]"
    >
      <span className="text-text-secondary">
        {label.field(facet.owner, facet.facet.field, SURFACE)}
      </span>
      <ListedRelation resource={facet.facet.target} id={facet.selected.id} />
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t(($) => $.facet.clear, { name })}
        onClick={onClear}
        className="me-1"
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
      </Button>
    </span>
  );
}

function FacetToggle({
  facet,
  hidden,
  onShow,
}: {
  readonly facet: FacetState | undefined;
  readonly hidden: boolean;
  readonly onShow: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  if (facet === undefined || !hidden) return null;
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="max-lg:hidden"
      aria-label={t(($) => $.facet.show, { name: label.resourceInline(facet.facet.target.def) })}
      onClick={onShow}
    >
      <HugeiconsIcon icon={SidebarLeftIcon} strokeWidth={1.5} />
    </Button>
  );
}

const STACK_PX = 640;

function useSpacious(
  start: RefObject<HTMLDivElement | null>,
  bar: RefObject<HTMLDivElement | null>,
  enabled: boolean,
): boolean {
  const [spacious, setSpacious] = useState(false);
  useLayoutEffect(() => {
    const own = start.current;
    const filters = bar.current;
    const toolbar = own?.parentElement;
    if (!enabled || own === null || filters === null || toolbar === null || toolbar === undefined)
      return undefined;
    const measure = () => {
      const need = labelsNeed(toolbar);
      const shown = toolbar.hasAttribute("data-spacious") ? need : 0;
      setSpacious(need > 0 && startSpare(own, filters) + shown >= need);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(toolbar);
    for (const part of [...own.children, ...filters.children]) observer.observe(part);
    const mutations = new MutationObserver(measure);
    mutations.observe(own, {
      childList: true,
      subtree: true,
      attributeFilter: ["data-folded", "data-need"],
    });
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [start, bar, enabled]);
  return enabled && spacious;
}

function ViewBar({
  title,
  start,
  filters,
  end,
}: {
  readonly title: string;
  readonly start: ReactNode;
  readonly filters: ReactNode;
  readonly end: ReactNode;
}): ReactElement {
  const [measure, width] = useElementWidth<HTMLElement>();
  const active = useHasFilters();
  const [crowded, setCrowded] = useState<Crowding>("fits");
  const [overflowAt, setOverflowAt] = useState<number | undefined>(undefined);
  const narrow = width > 0 && width < STACK_PX;
  const squeezed = overflowAt !== undefined && width <= overflowAt;
  const stacked = active && (narrow || squeezed);
  if (!active && overflowAt !== undefined) setOverflowAt(undefined);
  const crowd = useCallback(
    (next: Crowding) => {
      setCrowded(next);
      if (next === "overflow") setOverflowAt(width);
    },
    [width],
  );
  const startRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const spacious = useSpacious(
    startRef,
    barRef,
    width >= ROOMY_TOOLBAR_PX && !stacked && (crowded === "fits" || !active),
  );
  const bar = (
    <div ref={barRef} className="flex min-w-(--control-h) flex-1 items-center gap-1">
      {filters}
      <FilterBar scroll={stacked} onCrowding={crowd} />
    </div>
  );
  return (
    <header
      ref={measure}
      data-slot="list-header"
      className="flex shrink-0 flex-col border-b border-border"
    >
      <h1 className="sr-only">{title}</h1>
      <div
        data-slot="toolbar"
        data-cramped={crowded !== "fits" && active && !stacked ? "" : undefined}
        data-spacious={spacious ? "" : undefined}
        className="@container/toolbar flex h-(--toolbar-h) min-w-0 items-center gap-2 px-(--gutter)"
      >
        <div
          ref={startRef}
          className="flex min-w-0 flex-1 items-center gap-2 @max-[26rem]/toolbar:gap-1"
        >
          {start}
          {stacked ? null : bar}
        </div>
        {end}
      </div>
      {stacked ? (
        <div
          data-slot="filter-row"
          data-scroll="sideways"
          className="flex h-(--toolbar-h) min-w-0 items-center overflow-x-auto overscroll-x-contain px-(--gutter) [scrollbar-width:none]"
        >
          {bar}
        </div>
      ) : null}
    </header>
  );
}

export function ListHeader({
  model,
  facet,
  facetHidden,
  layout,
  onShowFacet,
  onReset,
}: {
  readonly model: TableModel;
  readonly facet: FacetState | undefined;
  readonly facetHidden: boolean;
  readonly layout: LayoutChoice;
  readonly onShowFacet: () => void;
  readonly onReset?: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const { resource, state } = model;
  const label = useLabel();
  const { def } = resource;
  const owned = state.query.filters.filter((filter) => facet?.owns(filter) === true);
  const rest = {
    ...state.query,
    filters: state.query.filters.filter((filter) => !owned.includes(filter)),
  };
  const view = activeView(def, rest);
  const base = view?.query.filters ?? [];
  const extra = view === undefined ? rest.filters : [];
  return (
    <ListFilters
      resource={resource}
      filters={extra}
      onFiltersChange={(filters) =>
        state.setQuery({
          ...state.query,
          filters: [...base, ...owned, ...filters],
          page: firstPage(state.query.page),
        })
      }
    >
      <ViewBar
        title={label.resource(def)}
        start={
          <>
            <FacetToggle facet={facet} hidden={facetHidden} onShow={onShowFacet} />
            <ViewTabs resource={resource} query={rest} />
          </>
        }
        filters={
          <>
            {facet === undefined ? null : (
              <FacetChip facet={facet} onClear={() => state.setQuery(facet.select(undefined))} />
            )}
            {onReset === undefined ? null : (
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                data-slot="list-reset"
                onClick={onReset}
              >
                {t(($) => $.list.reset)}
              </Button>
            )}
          </>
        }
        end={
          model.selected.size > 0 ? (
            <Selection model={model} />
          ) : (
            <ListActions model={model} layout={layout} />
          )
        }
      />
    </ListFilters>
  );
}

const NUMERIC_IDS: ReadonlySet<string> = new Set(["integer", "number"]);

function selectedIds(def: AdminResource["def"], selected: ReadonlySet<string>): readonly Id[] {
  const type = def.fields.find((field) => field.name === def.idField)?.type;
  const numeric = type !== undefined && NUMERIC_IDS.has(type);
  return [...selected].map((id) => (numeric ? Number(id) : id));
}

function keptIds(selected: ReadonlySet<string>, result: BulkResult): ReadonlySet<string> {
  const done = new Set(result.succeeded.map(String));
  return new Set([...selected].filter((id) => !done.has(id)));
}
