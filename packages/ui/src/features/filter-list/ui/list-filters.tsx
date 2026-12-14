import type { AdminResource, FieldDef } from "@admigo/core";
import { PlusSignIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { isEqual } from "es-toolkit/predicate";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isPhone, siteDomain } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { WITHIN, WithinPreset } from "@/shared/lib";
import { findKind, useKindFormat, useSettings } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import type { LabelSurface } from "@/shared/i18n";
import {
  FilterChip,
  Filters,
  FiltersBuilder,
  flattenFilterRules,
  useFilterActions,
  useFilterState,
} from "@/shared/ui/reui";
import type { FilterLabels, FilterQuery } from "@/shared/ui/reui";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn";
import {
  filterFields,
  fromFilterQuery,
  toFilterQuery,
  withoutStaleDependents,
} from "../model/filter-fields";
import { withKindEditors } from "./kind-filter";
import type { Filter, FilterOp } from "../model/filter-fields";
import type { AdmigoMessages } from "@/shared/i18n";
import { withFieldPresentation } from "./field-filters";
import { withRelationValues } from "./relation-filter";
import { withSourceOptions } from "./source-filter";
import { withOptionCounts } from "./option-counts";
import { withPinned } from "../model/pinned-filters";
import { boundIssue, boundsOf, withBounds } from "../model/bound-filters";
import { loadPhoneNumbers, notify } from "@/shared/lib";

const SURFACE: LabelSurface = "filter";
const NO_FILTERS: readonly Filter[] = [];

export interface ListFiltersProps {
  readonly resource: AdminResource;
  readonly filters: readonly Filter[];
  readonly onFiltersChange: (filters: readonly Filter[]) => void;
  readonly base?: readonly Filter[];
  readonly children: ReactNode;
}

function useLabels(): Partial<FilterLabels> & { readonly unset: string } {
  const { t } = useTranslation();
  const format = useFormat();
  return useMemo(
    () => ({
      addFilter: t(($) => $.list.addFilter),
      clear: t(($) => $.list.clearFilters),
      searchFields: t(($) => $.filters.searchFields),
      searchOperators: t(($) => $.filters.searchOperators),
      searchOptions: t(($) => $.filters.searchOptions),
      back: t(($) => $.filters.back),
      apply: t(($) => $.filters.apply),
      empty: t(($) => $.filters.empty),
      loading: t(($) => $.filters.loading),
      remove: t(($) => $.filters.remove),
      filtersLabel: t(($) => $.filters.label),
      valuePlaceholder: t(($) => $.filters.valuePlaceholder),
      selectPlaceholder: t(($) => $.filters.selectPlaceholder),
      noValue: t(($) => $.filters.noValue),
      unset: t(($) => $.filters.unset),
      countShort: format.count,
      countExact: (count: number) => format.number(count),
    }),
    [t, format],
  );
}

const OPERATOR_LABELS: Readonly<Record<FilterOp | typeof WITHIN, ($: AdmigoMessages) => string>> = {
  eq: ($) => $.filters.operators.eq,
  neq: ($) => $.filters.operators.neq,
  lt: ($) => $.filters.operators.lt,
  lte: ($) => $.filters.operators.lte,
  gt: ($) => $.filters.operators.gt,
  gte: ($) => $.filters.operators.gte,
  in: ($) => $.filters.operators.in,
  notIn: ($) => $.filters.operators.notIn,
  contains: ($) => $.filters.operators.contains,
  startsWith: ($) => $.filters.operators.startsWith,
  isNull: ($) => $.filters.operators.isNull,
  hasAny: ($) => $.filters.operators.hasAny,
  hasAll: ($) => $.filters.operators.hasAll,
  hasNone: ($) => $.filters.operators.hasNone,
  within: ($) => $.filters.operators.within,
};

function useOperatorLabel(): (op: FilterOp | typeof WITHIN) => string {
  const { t } = useTranslation();
  return useMemo(() => (op: FilterOp | typeof WITHIN) => t(OPERATOR_LABELS[op]), [t]);
}

export function ListFilters({
  resource,
  filters,
  onFiltersChange,
  base = NO_FILTERS,
  children,
}: ListFiltersProps): ReactElement {
  const label = useLabel();
  const format = useFormat();
  const operator = useOperatorLabel();
  const labels = useLabels();
  const supported = resource.capabilities().filterOps;
  const admin = useAdmin();
  const client = useQueryClient();
  const settings = useSettings();
  const { statuses } = settings;
  const kindFormat = useKindFormat(resource.def.name);
  const { t } = useTranslation();
  const presetLabel = useCallback(
    (preset: WithinPreset) => t(($) => $.dashboard.period.presets[preset]),
    [t],
  );
  const bounds = useMemo(
    () => boundsOf(settings.fields, resource.def.name),
    [settings.fields, resource.def.name],
  );
  const fields = useMemo(() => {
    const kindOf = (field: FieldDef) => findKind(settings, field, resource.def.name);
    const built = withKindEditors(
      resource.def.fields,
      withFieldPresentation(
        resource.def,
        withSourceOptions(
          admin,
          client,
          resource.def,
          withRelationValues(
            admin,
            client,
            resource.def,
            filterFields(
              resource.def,
              supported,
              {
                field: (def, field) => label.field(def, field, SURFACE),
                enumValue: (def, field, value) => label.enumValue(def, field, value, SURFACE),
                operator,
                unset: labels.unset,
              },
              format.phoneCountry,
              kindOf,
              kindFormat,
            ),
          ),
          [...base, ...filters],
        ),
        statuses,
        format,
        presetLabel,
        (field, value) =>
          siteDomain(field, value, settings.fields?.[resource.def.name]?.[field.name]?.site),
      ),
      kindOf,
      kindFormat,
    );
    return withBounds(withOptionCounts(resource, client, built, [...base, ...filters]), bounds);
  }, [
    base,
    bounds,
    admin,
    client,
    resource,
    filters,
    supported,
    label,
    labels.unset,
    operator,
    format,
    statuses,
    settings,
    kindFormat,
    presetLabel,
  ]);
  const pinned = useMemo(
    () =>
      Object.entries(settings.fields?.[resource.def.name] ?? {}).flatMap(([name, display]) =>
        display.pinnedFilter === true ? [name] : [],
      ),
    [settings.fields, resource.def.name],
  );
  const shape = (next: FilterQuery) => withPinned(next, pinned, fields);
  const [query, setQuery] = useState<FilterQuery>(() =>
    shape(toFilterQuery(filters, resource.def, format.timeZone, new Date(), bounds)),
  );
  const [seen, setSeen] = useState(filters);
  if (!isEqual(seen, filters)) {
    setSeen(filters);
    if (
      !isEqual(
        fromFilterQuery(query, resource.def, supported, format.phoneCountry, format.timeZone),
        filters,
      )
    ) {
      setQuery(shape(toFilterQuery(filters, resource.def, format.timeZone, new Date(), bounds)));
    }
  }
  return (
    <Filters
      fields={fields}
      query={query}
      labels={labels}
      size="sm"
      operatorEditsOnly
      onQueryChange={async (next) => {
        setQuery(shape(next));
        if (resource.def.fields.some(isPhone)) await loadPhoneNumbers();
        const core = withoutStaleDependents(
          resource.def,
          filters,
          fromFilterQuery(next, resource.def, supported, format.phoneCountry, format.timeZone),
        );
        const issue = boundIssue(core, bounds);
        if (issue !== undefined) {
          notify.failure(t(($) => $.filters.boundsOrder, issue));
          return;
        }
        if (!isEqual(core, filters)) onFiltersChange(core);
      }}
    >
      {children}
    </Filters>
  );
}

function naturalWidth(chip: Element): number {
  const slack = [...chip.querySelectorAll<HTMLElement>("*")]
    .filter((part) => getComputedStyle(part).textOverflow === "ellipsis")
    .reduce((sum, part) => sum + Math.max(0, part.scrollWidth - part.clientWidth), 0);
  return Math.max(chip.getBoundingClientRect().width + slack, chip.scrollWidth);
}

function partsWidth(parts: readonly Element[], gap: number): number {
  return parts.reduce((sum, part, index) => sum + naturalWidth(part) + (index === 0 ? 0 : gap), 0);
}

function barWidth(region: Element, allChips: boolean): number {
  const bar = region.querySelector('[data-slot="filter-bar"]');
  if (bar === null) return region.scrollWidth;
  const gap = Number.parseFloat(getComputedStyle(bar).columnGap) || 0;
  return [...bar.children].reduce((sum, child, index) => {
    const chips = child.getAttribute("data-slot") === "filter-chips";
    const parts = chips ? [...child.children].slice(0, allChips ? undefined : 1) : [child];
    const width = partsWidth(parts, Number.parseFloat(getComputedStyle(child).columnGap) || 0);
    return sum + width + (index === 0 ? 0 : gap);
  }, 0);
}

export function filterNeed(region: Element): number {
  return barWidth(region, false);
}

export function filterWant(region: Element): number {
  const gap = Number.parseFloat(getComputedStyle(region).columnGap) || 0;
  return [...region.children].reduce(
    (sum, child, index) =>
      sum +
      (child.getAttribute("data-slot") === "filter-bar"
        ? barWidth(region, true)
        : naturalWidth(child)) +
      (index === 0 ? 0 : gap),
    0,
  );
}

function roomFor(node: HTMLElement): number {
  const bar = node.parentElement;
  if (bar === null) return node.clientWidth;
  const others = [...bar.children].filter((child) => child !== node);
  const gap = Number.parseFloat(getComputedStyle(bar).columnGap) || 0;
  return (
    bar.clientWidth -
    others.reduce((sum, child) => sum + child.getBoundingClientRect().width + gap, 0)
  );
}

const LABEL_GAP_PX = 6;

function toolbarLabels(node: HTMLElement): readonly HTMLElement[] {
  const toolbar = node.closest('[data-slot="toolbar"]');
  return toolbar === null ? [] : [...toolbar.querySelectorAll<HTMLElement>("[data-toolbar-label]")];
}

function isFolded(label: HTMLElement): boolean {
  return getComputedStyle(label).position === "absolute";
}

export type Crowding = "fits" | "compact" | "overflow";

function crowding(node: HTMLElement, lead: Element | undefined, room: number): Crowding {
  if (lead === undefined) return "fits";
  const labels = toolbarLabels(node);
  const folded = labels.filter(isFolded);
  const spare = folded.reduce((sum, label) => sum + label.scrollWidth + LABEL_GAP_PX, 0);
  const need = naturalWidth(lead);
  if (need <= room - spare + 0.5) return "fits";
  if (need <= room + 0.5 || folded.length < labels.length) return "compact";
  return "overflow";
}

function useFold(
  count: number,
  onCrowding: (crowding: Crowding) => void,
): {
  readonly row: (node: HTMLDivElement | null) => void;
  readonly fold: number;
} {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [fold, setFold] = useState(count);
  useLayoutEffect(() => {
    if (node === null) return undefined;
    const measure = () => {
      const room = roomFor(node);
      const gap = Number.parseFloat(getComputedStyle(node).columnGap) || 0;
      const chips = [...node.children];
      onCrowding(crowding(node, chips[0], room));
      let used = 0;
      const first = chips.findIndex((chip, index) => {
        used += naturalWidth(chip) + (index === 0 ? 0 : gap);
        return used > room + 0.5;
      });
      setFold(first === -1 ? chips.length : Math.max(1, first));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    if (node.parentElement !== null) {
      observer.observe(node.parentElement);
      for (const child of node.parentElement.children) observer.observe(child);
    }
    for (const child of node.children) observer.observe(child);
    return () => observer.disconnect();
  }, [node, count, onCrowding]);
  return { row: setNode, fold: Math.min(fold, count) };
}

export function useHasFilters(): boolean {
  return useFilterState().ruleCount > 0;
}

const IGNORE_CROWDING = (): void => undefined;

export function FilterBar({
  scroll = false,
  onCrowding = IGNORE_CROWDING,
}: {
  readonly scroll?: boolean;
  readonly onCrowding?: (crowding: Crowding) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { query, ruleCount } = useFilterState();
  const actions = useFilterActions();
  const rules = useMemo(() => flattenFilterRules(query), [query]);
  const folding = useFold(rules.length, onCrowding);
  const { row, fold } = scroll ? { row: undefined, fold: rules.length } : folding;
  if (actions.index.roots.length === 0) return null;
  const folded = rules.slice(fold);
  return (
    <div
      role="toolbar"
      aria-label={actions.labels.filtersLabel}
      data-slot="filter-bar"
      className={cn("flex items-center gap-1", scroll ? "shrink-0" : "min-w-0 flex-1")}
    >
      <div
        ref={row}
        data-slot="filter-chips"
        className={cn(
          "flex items-center gap-1 empty:hidden",
          !scroll && "relative -m-1 min-w-0 overflow-hidden p-1",
        )}
      >
        {rules.map((rule, position) => (
          <span
            key={rule.id}
            inert={position >= fold}
            className={cn(
              "flex",
              position === 0 ? "min-w-0 shrink" : "shrink-0",
              position >= fold && "invisible absolute",
            )}
          >
            <FilterChip rule={rule} index={position} />
          </span>
        ))}
      </div>
      {folded.length === 0 ? null : (
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0 tabular-nums"
                aria-label={t(($) => $.list.moreFilters, { count: folded.length })}
              />
            }
          >
            {t(($) => $.list.moreFiltersShort, { count: folded.length })}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-max max-w-105 min-w-70 gap-1 p-2">
            {folded.map((rule, offset) => (
              <FilterChip key={rule.id} rule={rule} index={fold + offset} />
            ))}
          </PopoverContent>
        </Popover>
      )}
      <FiltersBuilder
        trigger={
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            aria-label={ruleCount > 0 ? t(($) => $.list.addFilter) : t(($) => $.list.filter)}
          >
            <HugeiconsIcon icon={PlusSignIcon} strokeWidth={1.5} />
            <span className={ruleCount > 0 ? "sr-only" : "max-sm:sr-only"}>
              {t(($) => $.list.filter)}
            </span>
          </Button>
        }
      />
      {ruleCount === 0 ? null : (
        <Button variant="ghost" size="sm" className="shrink-0" onClick={() => actions.clearQuery()}>
          {t(($) => $.list.clearFilters)}
        </Button>
      )}
    </div>
  );
}
