import type { AdminResource, Query, SavedView } from "@admigo/core";
import { ArrowDown01Icon, Layers01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactElement, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { filterNeed, filterWant } from "@/features/filter-list";
import {
  activeView,
  countQuery,
  defaultQuery,
  isViewModified,
  listViews,
  missingLocale,
  searchFor,
  useContentLocale,
} from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/ui/shadcn";
import { CountBadge, SegmentThumb } from "@/shared/ui/data";
import { REGION_GAP, TAB_GAP, fitCount, labelsNeed } from "../model/view-fit";

const TAB =
  "relative flex h-(--control-h) shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium whitespace-nowrap outline-none transition-colors duration-fast focus-visible:focus-inset";

const TAB_IDLE = "text-text-secondary hover:bg-fill-subtle hover:text-text-strong";

const TAB_ACTIVE = "text-text-strong";

const ALL_VIEW = "all";

const LINKED_VIEW = "$linked:";

function TabCount({
  resource,
  view,
  active,
}: {
  readonly resource: AdminResource;
  readonly view: SavedView;
  readonly active: boolean;
}) {
  const count = useQuery(countQuery(resource, view.query));
  if (count.data === undefined) return null;
  return (
    <CountBadge
      value={count.data}
      active={active}
      attention={view.attention === true && count.data > 0}
      slot="tab-count"
    />
  );
}

function useViewName(): (view: SavedView) => string {
  const { t } = useTranslation();
  const { name } = useContentLocale();
  return (view) => {
    const locale = missingLocale(view);
    return locale === undefined
      ? view.name
      : t(($) => $.list.missingView, { language: name(locale) });
  };
}

function ViewTab({
  resource,
  view,
  active,
  modified,
}: {
  readonly resource: AdminResource;
  readonly view: SavedView;
  readonly active: boolean;
  readonly modified: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const viewName = useViewName();
  const admin = useAdmin();
  const own = view.resource === resource.def.name ? resource : admin.resource(view.resource);
  return (
    <Link
      to={ROUTE_PATHS.list}
      params={{ resource: own.def.name }}
      search={searchFor(own, view.query)}
      aria-current={active ? "page" : undefined}
      data-slot="view-tab"
      className={cn("group/tab", TAB, active ? TAB_ACTIVE : TAB_IDLE)}
    >
      {viewName(view)}
      {missingLocale(view) === undefined ? (
        <TabCount resource={own} view={view} active={active} />
      ) : null}
      {modified ? <span className="sr-only">{t(($) => $.list.viewModified)}</span> : null}
    </Link>
  );
}

function hasOtherViews(views: readonly SavedView[]): boolean {
  return views.some((view) => view.isDefault !== true || view.query.filters.length > 0);
}

function useFitting(count: number): {
  readonly list: RefObject<HTMLDivElement | null>;
  readonly fitting: number;
} {
  const list = useRef<HTMLDivElement>(null);
  const [fitting, setFitting] = useState(count);
  const widths = useRef<number[]>([]);
  useLayoutEffect(() => {
    const element = list.current;
    const box = element?.parentElement;
    if (element === null || box === null || box === undefined) return undefined;
    const aside = element.nextElementSibling;
    const tabs = () => Array.from(element.querySelectorAll<HTMLElement>('[data-slot="view-tab"]'));
    const measure = () => {
      const shown = tabs();
      widths.current = widths.current.length === count ? widths.current : [];
      shown.forEach((tab, index) => {
        widths.current[index] = Math.max(widths.current[index] ?? 0, tab.offsetWidth);
      });
      const half = Math.min(aside === null ? 0 : filterWant(aside), box.clientWidth / 2);
      const reserved = Math.max(half, aside === null ? 0 : filterNeed(aside));
      const available = box.clientWidth - reserved - REGION_GAP;
      const toolbar = box.closest('[data-slot="toolbar"]');
      const labels = toolbar?.hasAttribute("data-spacious") === true ? labelsNeed(toolbar) : 0;
      const fit = fitCount(widths.current, available);
      const full = widths.current.reduce((sum, width) => sum + width + TAB_GAP, 0);
      if (fitCount(widths.current, available + labels) === count)
        element.dataset["need"] = String(Math.ceil(full));
      else delete element.dataset["need"];
      setFitting(fit < count && fit <= 1 ? 0 : fit);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    if (aside !== null) {
      observer.observe(aside);
      for (const child of aside.children) observer.observe(child);
    }
    tabs().forEach((tab) => observer.observe(tab));
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) measure();
    });
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [count]);
  return { list, fitting };
}

export function ViewTabs({
  resource,
  query,
}: {
  readonly resource: AdminResource;
  readonly query: Query;
}): ReactElement | null {
  const { t } = useTranslation();
  const viewName = useViewName();
  const admin = useAdmin();
  const label = useLabel();
  const { tabs } = useSettings();
  const configured = resource.def.views ?? [];
  const linked = (tabs?.[resource.def.name] ?? []).flatMap((name): SavedView[] => {
    const other = admin.findResource(name);
    return other === undefined
      ? []
      : [
          {
            id: `${LINKED_VIEW}${name}`,
            resource: name,
            name: label.resource(other.def),
            scope: "global",
            query: defaultQuery(other.def),
          },
        ];
  });
  const declared = [...listViews(resource.def), ...linked];
  const fallback: SavedView = {
    id: ALL_VIEW,
    resource: resource.def.name,
    name: t(($) => $.list.allTab),
    scope: "global",
    query: { ...defaultQuery(resource.def), filters: [] },
    isDefault: true,
  };
  const views = configured.length === 0 ? [fallback, ...declared] : declared;
  const current =
    activeView(resource.def, query) ?? (configured.length === 0 ? fallback : undefined);
  const { list, fitting } = useFitting(views.length);
  if (!hasOtherViews(declared)) return null;
  const shown = views.slice(0, fitting);
  const folded = views.slice(fitting);
  const foldedActive = folded.some((view) => view.id === current?.id);
  return (
    <nav
      ref={list}
      data-folded={folded.length > 0 ? "" : undefined}
      aria-label={t(($) => $.list.views)}
      className={cn(
        "relative flex min-w-0 shrink-0 items-center gap-0.5 overflow-hidden transition-opacity duration-base starting:opacity-0",
      )}
    >
      <SegmentThumb className="rounded-md bg-fill" />
      {shown.map((view) => (
        <ViewTab
          key={view.id}
          resource={resource}
          view={view}
          active={view.id === current?.id}
          modified={view.id === current?.id && isViewModified(view, query)}
        />
      ))}
      {folded.length === 0 ? null : (
        <DropdownMenu>
          <DropdownMenuTrigger
            data-here={foldedActive ? "true" : undefined}
            aria-label={
              shown.length > 0
                ? undefined
                : current === undefined
                  ? t(($) => $.list.views)
                  : t(($) => $.list.viewsCurrent, { view: viewName(current) })
            }
            className={cn(
              TAB,
              foldedActive ? TAB_ACTIVE : TAB_IDLE,
              shown.length === 0 && "w-(--control-h) justify-center px-0",
            )}
          >
            {shown.length === 0 ? (
              <HugeiconsIcon
                data-slot="views-icon"
                icon={Layers01Icon}
                strokeWidth={1.5}
                className="size-4 shrink-0"
              />
            ) : (
              <>
                <span className="truncate">{t(($) => $.list.moreViews)}</span>
                <HugeiconsIcon
                  data-slot="chevron"
                  icon={ArrowDown01Icon}
                  strokeWidth={1.5}
                  className="size-3 shrink-0"
                />
              </>
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {folded.map((view) => (
              <DropdownMenuItem
                key={view.id}
                render={
                  <Link
                    to={ROUTE_PATHS.list}
                    params={{ resource: resource.def.name }}
                    search={searchFor(resource, view.query)}
                  />
                }
              >
                {viewName(view)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );
}
