import type { AdminResource } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { lazy, Suspense, useEffect } from "react";
import type { ComponentType, ReactElement } from "react";
import { defaultQuery, firstPage, listQuery, rememberList } from "@/entities/resource";
import { useRememberRecord } from "@/features/search-global";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { ListArchetype, ListSectionContext } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { useElementWidth, useMediaQuery } from "@/shared/lib";
import { ListBanner, MetricsBand } from "@/widgets/insights";
import { usePeek } from "@/widgets/record-view";
import {
  ChartView,
  DirectoryView,
  FeedView,
  GalleryView,
  LookupView,
  MapView,
  SettingsView,
  ScheduleView,
} from "@/widgets/resource-views";
import type { ResourceViewProps } from "@/widgets/resource-views";
import { useFacet } from "../model/use-facet";
import { TreeFacet } from "./tree-facet";
import { useLayoutHotkeys, useListState, useTableModel } from "@/widgets/resource-table";
import type { LayoutChoice } from "@/widgets/resource-table";
import { peekPlacement } from "../model/use-dock";
import { useListLayout } from "../model/use-layout";
import { useListEntry } from "../model/use-list-entry";
import { useListOpening } from "../model/use-list-opening";
import { useBoardFacts } from "../model/board";
import { ListPeek } from "./list-peek";
import { ListTable } from "./list-table";
import { useFacetLayout } from "../model/facet-layout";
import { ListHeader } from "./list-header";

const BAND_BESIDE_PREVIEW = "(min-width: 1600px)";

function CalendarView(props: ResourceViewProps): ReactElement | null {
  return <ScheduleView {...props} mode="calendar" />;
}

function TimelineView(props: ResourceViewProps): ReactElement | null {
  return <ScheduleView {...props} mode="timeline" />;
}

const QUIET: ReadonlySet<ListArchetype> = new Set(["feed", "lookup", "chart", "settings"]);

const READERS: ReadonlySet<ListArchetype> = new Set(["feed"]);

const VIEWS: Partial<Record<ListArchetype, ComponentType<ResourceViewProps>>> = {
  gallery: GalleryView,
  directory: DirectoryView,
  lookup: LookupView,
  feed: FeedView,
  calendar: CalendarView,
  timeline: TimelineView,
  chart: ChartView,
  map: MapView,
  settings: SettingsView,
};

const ResourceBoard = lazy(async () => ({
  default: (await import("./resource-board")).ResourceBoard,
}));

function ListBefore(context: ListSectionContext): ReactElement | null {
  const before = useSettings().lists?.[context.resource]?.before;
  if (before === undefined || before === null) return null;
  return (
    <div
      data-slot="list-before"
      className="max-h-[50%] shrink-0 overflow-y-auto border-b border-border px-(--gutter) py-3"
    >
      {typeof before === "function" ? before(context) : before}
    </div>
  );
}

function useLayoutChoice(resource: AdminResource): {
  readonly list: ReturnType<typeof useListLayout>;
  readonly choice: LayoutChoice;
} {
  const label = useLabel();
  const list = useListLayout(resource);
  const choice: LayoutChoice = {
    archetypes: list.archetypes,
    current: list.archetype,
    fields: list.fields.map((field) => ({
      name: field.name,
      label: label.field(resource.def, field),
    })),
    board: list.board?.name,
    onChange: list.choose,
  };
  useLayoutHotkeys(choice);
  return { list, choice };
}

function ListContent({ resource }: { readonly resource: AdminResource }): ReactElement {
  const state = useListState(resource);
  const model = useTableModel(resource, state);
  const peek = usePeek(resource.def.name);
  const facet = useFacet(resource, state.query);
  const facetLayout = useFacetLayout(resource.def.name);
  const { def } = resource;
  const { query } = state;
  useEffect(() => rememberList(def.name, query), [def.name, query]);
  const entry = useListEntry(resource, query);
  const opening = useListOpening(resource, model.rows.rows);
  const { canOpen, canPreview } = opening;
  const { list, choice } = useLayoutChoice(resource);
  const { board, archetype } = list;
  const View = VIEWS[archetype];
  const [measure, listWidth] = useElementWidth<HTMLDivElement>();
  const faceted = facet !== undefined && !facetLayout.hidden;
  const placement = peekPlacement(listWidth, faceted ? facetLayout.width : 0);
  const reads = READERS.has(archetype);
  const previewed = reads || !canPreview ? undefined : peek.id;
  useRememberRecord(def.name, peek.id);
  const roomy = useMediaQuery(BAND_BESIDE_PREVIEW);
  const facts = useBoardFacts(def, model, board);
  const active = peek.id === undefined ? {} : { activeId: peek.id };
  const search = query.search === undefined ? {} : { search: query.search };
  const listed = useQuery({ ...listQuery(resource, query), enabled: false });
  const listFailed = listed.isError && listed.data === undefined;
  return (
    <div ref={measure} className="relative flex min-h-0 flex-1">
      {facet === undefined || facetLayout.hidden ? null : (
        <TreeFacet
          resource={resource}
          facet={facet.facet}
          tree={facet.tree}
          selected={facet.selected?.id}
          width={facetLayout.width}
          onWidth={(width) => facetLayout.update({ width })}
          onSelect={(node) => state.setQuery(facet.select(node))}
          onHide={() => facetLayout.update({ hidden: true })}
        />
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ListHeader
          model={model}
          facet={facet}
          facetHidden={facetLayout.hidden}
          layout={choice}
          onShowFacet={() => facetLayout.update({ hidden: false })}
          onReset={entry.reset}
        />
        {def.description === undefined ? null : (
          <p
            data-slot="list-description"
            className="shrink-0 truncate border-b border-border px-(--gutter) py-2 text-sm text-text-secondary"
            title={def.description}
          >
            {def.description}
          </p>
        )}
        <ListBanner resource={def.name} filters={query.filters} {...search} />
        <ListBefore resource={def.name} query={query} setQuery={state.setQuery} />
        {QUIET.has(archetype) || listFailed || (previewed !== undefined && !roomy) ? null : (
          <MetricsBand
            resource={def.name}
            filters={query.filters}
            {...search}
            onFilter={(filters) =>
              state.setQuery({ ...query, filters, page: firstPage(query.page) })
            }
          />
        )}
        {View === undefined ? null : (
          <View
            resource={def.name}
            query={query}
            {...active}
            {...(opening.linked
              ? { onOpen: opening.openAt }
              : reads
                ? canOpen
                  ? { onOpen: peek.openPage }
                  : {}
                : canPreview
                  ? { onOpen: peek.open }
                  : {})}
          />
        )}
        {board === undefined ? null : (
          <Suspense fallback={<div aria-busy className="flex min-h-0 flex-1 flex-col" />}>
            <ResourceBoard
              resource={resource}
              query={query}
              field={board}
              facts={facts}
              onReset={() => state.setQuery(defaultQuery(def), { replace: true })}
              {...active}
              {...(opening.linked
                ? { onOpen: opening.openAt }
                : canPreview
                  ? { onOpen: peek.open }
                  : {})}
            />
          </Suspense>
        )}
        {archetype !== "table" ? null : (
          <ListTable
            resource={resource}
            model={model}
            opening={opening}
            peek={peek}
            activeId={previewed}
            beside={faceted ? facet.facet.target.def.name : undefined}
          />
        )}
      </div>
      {previewed === undefined ? null : (
        <ListPeek
          resource={resource}
          id={previewed}
          overlay={placement === "overlay"}
          query={query}
          peek={peek}
        />
      )}
    </div>
  );
}

export function ResourceListPage(): ReactElement | null {
  const admin = useAdmin();
  const { resource: name } = useParams({ strict: false });
  const resource = admin.findResource(name);
  if (resource === undefined) return null;
  return <ListContent key={resource.def.name} resource={resource} />;
}
