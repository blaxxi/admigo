import type { AdminResource, FieldDef } from "@admigo/core";
import { Link } from "@tanstack/react-router";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo } from "react";
import type { ReactElement, ReactNode, RefCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  childShape,
  defaultQuery,
  ListMetaScope,
  nestedRecordId,
  recordId,
  ResourceEmpty,
  rowKey,
  searchFor,
} from "@/entities/resource";
import {
  CellActions,
  ListPlacedActions,
  useEditInPlace,
  useListPlacement,
} from "@/features/edit-record";
import { FilterBar, ListFilters } from "@/features/filter-list";
import { useAdmin } from "@/shared/api";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { useElementWidth } from "@/shared/lib";
import { CountBadge, PageTurner } from "@/shared/ui/data";
import { Button, Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/shadcn";
import type { Row } from "../model/columns";
import { useCellEditing } from "../model/use-cell-editing";
import { useRelatedColumns } from "../model/use-related-columns";
import type { RelatedColumns } from "../model/use-related-columns";
import { FIRST_PAGE, NO_FILTERS, quiet, useRelatedList } from "../model/use-related-list";
import type { RelatedList, RelationDef } from "../model/use-related-list";
import { Grid } from "./grid";
import { SearchBox } from "./list-toolbar";
import { searchable } from "../model/searchable";
import { useNestedActions } from "./nested-rows";
import type { NestedActions } from "./nested-rows";
import { useNestedRows } from "./preview-table";

const NO_SELECTION: ReadonlySet<string> = new Set();

export interface RelatedSectionProps {
  readonly parent: AdminResource;
  readonly parentId: string;
  readonly parentRecordId: string;
  readonly relation: RelationDef;
  readonly child: AdminResource;
  readonly limit: number;
  readonly title: string;
  readonly activeId?: string;
  readonly most?: number;
  readonly more?: { readonly label: string; readonly onOpen: () => void };
  readonly onOpen?: (resource: string, id: string) => void;
}

function MoreFooter({
  failed,
  pending,
  more,
  end,
  shown,
  onMore,
  onRetry,
}: {
  readonly failed: boolean;
  readonly pending: boolean;
  readonly more: boolean;
  readonly end: string | undefined;
  readonly shown: boolean;
  readonly onMore: () => void;
  readonly onRetry: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  if (failed)
    return (
      <div data-slot="related-more" role="alert" className="flex items-center gap-2 text-sm">
        <span className="text-destructive-foreground">{t(($) => $.list.moreFailed)}</span>
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t(($) => $.states.server.action)}
        </Button>
      </div>
    );
  if (more || pending)
    return (
      <div data-slot="related-more" className="flex justify-center">
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={onMore}
        >
          {t(($) => $.list.loadMore)}
        </Button>
      </div>
    );
  if (!shown) return null;
  return (
    <p data-slot="related-more" className="text-center text-xs text-text-tertiary">
      {end ?? t(($) => $.list.endOfList)}
    </p>
  );
}

function RelatedFooter({
  related,
  end,
}: {
  readonly related: RelatedList;
  readonly end: string | undefined;
}): ReactElement | null {
  const { t } = useTranslation();
  const { list, rows, following, pages, paging } = related;
  const { at, trail } = paging;
  if (related.appending)
    return (
      <MoreFooter
        failed={list.isError && trail.length > 0}
        pending={list.isPlaceholderData || (list.isFetching && list.data === undefined)}
        more={following !== undefined && !list.isPlaceholderData}
        end={rows.length > 0 ? end : undefined}
        shown={rows.length > 0}
        onMore={related.loadMore}
        onRetry={() => void list.refetch()}
      />
    );
  if (related.turning)
    return (
      <PageTurner
        slot="related-pager"
        label={t(($) => $.list.pageAt, { page: at })}
        back={trail.length > 0}
        next={following !== undefined && !list.isPlaceholderData}
        onTurn={(step) =>
          paging.setTrail((current) =>
            step > 0 && following !== undefined ? [...current, following] : current.slice(0, -1),
          )
        }
      />
    );
  if (pages === undefined) return null;
  return (
    <PageTurner
      slot="related-pager"
      label={t(($) => $.list.pageOf, { page: at, pages })}
      back={at > FIRST_PAGE}
      next={at < pages}
      onTurn={(step) => paging.setAt(at + step)}
    />
  );
}

function RelatedLinks({
  child,
  relation,
  related,
  more,
}: {
  readonly child: AdminResource;
  readonly relation: RelationDef;
  readonly related: RelatedList;
  readonly more: RelatedSectionProps["more"];
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const { def } = child;
  const { link, pages, rows } = related;
  const total = related.list.data?.total;
  if (more !== undefined)
    return (
      <Button variant="ghost" size="sm" className="ms-auto" onClick={more.onOpen}>
        {more.label}
      </Button>
    );
  if (total === undefined) return null;
  if (link === undefined)
    return total <= rows.length || pages !== undefined ? null : (
      <Button
        variant="ghost"
        size="sm"
        className="ms-auto"
        onClick={() => related.paging.showAll(total)}
      >
        {t(($) => $.record.viewAll, { count: total })}
      </Button>
    );
  if (!def.operations.list) return null;
  return (
    <Link
      to={ROUTE_PATHS.list}
      params={{ resource: def.name }}
      search={searchFor(child, { ...defaultQuery(def), filters: [link, ...related.find.filters] })}
      className="ms-auto rounded-sm text-sm font-medium text-text-secondary outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
    >
      {relation.moreLabel ??
        (total > rows.length && pages === undefined
          ? t(($) => $.record.viewAll, { count: total })
          : t(($) => $.record.openList, { resource: label.resourceInline(def) }))}
    </Link>
  );
}

function RelatedHeader({
  child,
  relation,
  related,
  title,
  hidden,
  placement,
  more,
  folds,
}: {
  readonly child: AdminResource;
  readonly relation: RelationDef;
  readonly related: RelatedList;
  readonly title: string;
  readonly folds: boolean;
  readonly hidden: number;
  readonly placement: ReturnType<typeof useListPlacement>;
  readonly more: RelatedSectionProps["more"];
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const { find } = related;
  const total = related.list.data?.total;
  return (
    <header className="flex h-7 items-center gap-2">
      <h2 className="text-base font-semibold text-text-strong">
        {folds ? (
          <CollapsibleTrigger className="group/fold -ms-1 flex items-center gap-1.5 rounded-md px-1 outline-none transition-colors duration-instant focus-visible:focus-ring">
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              strokeWidth={1.5}
              className="size-3.5 shrink-0 text-icon transition-transform duration-fast group-aria-expanded/fold:rotate-90 motion-reduce:transition-none rtl:-scale-x-100"
            />
            {title}
          </CollapsibleTrigger>
        ) : (
          title
        )}
      </h2>
      {total === undefined ? null : <CountBadge value={total} />}
      {find.searching ? (
        <SearchBox
          value={find.term}
          label={t(($) => $.list.search, { resource: label.resourceInline(child.def) })}
          className="ms-2 w-44"
          onChange={find.type}
          onEscape={() => find.type("")}
        />
      ) : null}
      {hidden === 0 ? null : (
        <span data-slot="related-hidden" title={t(($) => $.list.hiddenToFit, { count: hidden })}>
          <CountBadge value={hidden} prefix="+" />
        </span>
      )}
      <span className="ms-auto flex items-center gap-2">
        <ListPlacedActions placement={placement} className="flex items-center gap-2" />
        <RelatedLinks child={child} relation={relation} related={related} more={more} />
      </span>
      {placement.launcher.dialog}
    </header>
  );
}

interface RelatedTools {
  readonly editing: ReturnType<typeof useEditInPlace>;
  readonly cells: ReturnType<typeof useCellEditing>;
  readonly nestedRows: ReturnType<typeof useNestedRows>;
}

function RelatedGrid({
  child,
  relation,
  related,
  layout,
  nested,
  parent,
  props,
  tools,
  measure,
}: {
  readonly child: AdminResource;
  readonly relation: RelationDef;
  readonly related: RelatedList;
  readonly layout: RelatedColumns;
  readonly nested: NestedActions;
  readonly parent: Readonly<Record<string, string>> | undefined;
  readonly props: RelatedSectionProps;
  readonly tools: RelatedTools;
  readonly measure: RefCallback<HTMLDivElement>;
}): ReactElement {
  const settings = useSettings();
  const { def } = child;
  const { editing, cells, nestedRows } = tools;
  const { list, rows, sort } = related;
  const { trailing } = layout;
  const { onOpen, activeId, parentId } = props;
  const editsOnOpen = settings.forms?.[def.name]?.open === "edit";
  return (
    <div ref={measure} className="-mx-(--cell-px) flex min-w-0 flex-col">
      <Grid
        settling={layout.settling}
        def={def}
        columns={layout.columns}
        widths={layout.layout.widths}
        spare={layout.layout.spare}
        grows={layout.layout.grows}
        items={nestedRows.nest(rows.map((row) => ({ type: "row" as const, row })))}
        {...nestedRows.grid}
        loading={list.data === undefined && list.isFetching}
        refreshing={list.isPlaceholderData}
        offset={0}
        sort={sort}
        label={layout.header}
        rowId={(row) => rowKey(def, row)}
        tree={() => undefined}
        selected={NO_SELECTION}
        onSelect={() => undefined}
        selectable={false}
        embedded
        {...(relation.inline === true ? { edit: cells } : {})}
        onSort={(next) => related.setSort([next])}
        onHide={undefined}
        onResize={layout.resize}
        {...(trailing === undefined
          ? {}
          : {
              cellActions: (row: Row, field: FieldDef) =>
                trailing(field.name, row).length === 0 ? null : (
                  <CellActions
                    resource={child}
                    field={field}
                    id={rowKey(def, row)}
                    record={row}
                    {...(parent === undefined ? {} : { parent })}
                  />
                ),
            })}
        {...nested.grid}
        group={undefined}
        collapsedGroups={NO_SELECTION}
        onToggleGroup={() => undefined}
        onOpen={
          editsOnOpen && editing.edit !== undefined
            ? (row) => editing.edit?.(rowKey(def, row), row, parent)
            : onOpen === undefined || !def.operations.get
              ? undefined
              : (row) => onOpen(def.name, String(nestedRecordId(def, rowKey(def, row), parentId)))
        }
        empty={null}
        skeletonRows={related.paging.limit}
        {...(activeId === undefined ? {} : { activeId })}
      />
    </div>
  );
}

function FoldedSection({
  folds,
  relation,
  kind,
  subtree,
  header,
  body,
  dialogs,
}: {
  readonly folds: boolean;
  readonly relation: string;
  readonly kind: RelationDef["kind"];
  readonly subtree: boolean;
  readonly header: ReactNode;
  readonly body: ReactNode;
  readonly dialogs: ReactNode;
}): ReactElement {
  const frame = "flex min-w-0 flex-col gap-2";
  if (!folds)
    return (
      <section
        data-slot="related-list"
        data-relation={relation}
        data-relation-kind={kind}
        data-subtree={subtree || undefined}
        className={frame}
      >
        {header}
        {body}
        {dialogs}
      </section>
    );
  return (
    <Collapsible
      render={<section />}
      data-slot="related-list"
      data-relation={relation}
      data-relation-kind={kind}
      data-subtree={subtree || undefined}
      data-shape="audit"
      className={frame}
    >
      {header}
      <CollapsibleContent className={frame}>{body}</CollapsibleContent>
      {dialogs}
    </Collapsible>
  );
}

export function RelatedSection(props: RelatedSectionProps): ReactElement | null {
  const { parent, parentId, parentRecordId, relation, child, title, activeId, most, more } = props;
  const settings = useSettings();
  const admin = useAdmin();
  const { def } = child;
  const audit =
    childShape(def, relation.foreignKey, (name) => admin.findResource(name)?.def) === "audit";
  const related = useRelatedList({
    parent,
    parentId,
    parentRecordId,
    relation,
    child,
    initial: props.limit,
    more,
    searchable: relation.search === true && (searchable(child) || def.listing?.paginated === false),
  });
  const { list, rows, scope, find } = related;
  const nestedParent = useMemo(() => {
    const param = [...def.path.matchAll(/\{([^/{}]+)\}/g)].at(-1)?.[1];
    return param === undefined ? undefined : { [param]: parentId };
  }, [def.path, parentId]);
  const nested = useNestedActions(child, nestedParent);
  const tools: RelatedTools = {
    editing: useEditInPlace(child),
    cells: useCellEditing(child),
    nestedRows: useNestedRows(child),
  };
  const listed = useListPlacement(child, [scope], nestedParent, {
    resource: parent,
    id: parentRecordId,
    ...(related.holder === undefined ? {} : { record: related.holder }),
  });
  const placement = {
    ...listed,
    placed: listed.placed.filter(({ operation }) =>
      operation.params.some(
        (param) =>
          (param.in === "path" && nestedParent?.[param.name] !== undefined) ||
          (param.in === "query" && param.name === scope.field),
      ),
    ),
  };
  const [measure, measured] = useElementWidth<HTMLDivElement>();
  const layout = useRelatedColumns(child, relation, parent.def.name, rows, nested.acts, measured);
  const total = list.data?.total;
  const empty = list.data !== undefined && rows.length === 0;
  if (
    empty &&
    relation.showEmpty !== true &&
    placement.placed.length === 0 &&
    find.filters.length === 0 &&
    find.search === ""
  )
    return null;
  if (most !== undefined && (total ?? 0) > most) return null;
  if (list.data === undefined && list.error !== null && quiet(list.error)) return null;
  if (
    activeId !== undefined &&
    (total ?? rows.length) <= 1 &&
    rows.every((row) => String(recordId(def, row)) === activeId)
  )
    return null;
  const body = (
    <>
      {related.summary === undefined || related.summary === "" ? null : (
        <p data-slot="related-summary" className="-mt-1 text-xs text-text-secondary tabular-nums">
          {related.summary}
        </p>
      )}
      {relation.filters === true ? <FilterBar /> : null}
      {empty ? (
        <ResourceEmpty
          def={def}
          {...(relation.empty === undefined ? {} : { empty: relation.empty })}
          className="rounded-lg border border-border-subtle"
        />
      ) : (
        <RelatedGrid
          child={child}
          relation={relation}
          related={related}
          layout={layout}
          nested={nested}
          parent={nestedParent}
          props={props}
          tools={tools}
          measure={measure}
        />
      )}
      <RelatedFooter related={related} end={settings.lists?.[def.name]?.end} />
    </>
  );
  const header = (
    <RelatedHeader
      child={child}
      relation={relation}
      related={related}
      title={title}
      folds={audit}
      hidden={layout.hidden.length}
      placement={placement}
      more={more}
    />
  );
  const section = (
    <FoldedSection
      folds={audit}
      relation={relation.name}
      kind={relation.kind}
      subtree={scope.op === "in"}
      header={header}
      body={body}
      dialogs={
        <>
          {nested.dialog}
          {tools.editing.dialog}
        </>
      }
    />
  );
  const framed = <ListMetaScope value={list.data?.meta}>{section}</ListMetaScope>;
  if (relation.filters !== true) return framed;
  return (
    <ListFilters
      resource={child}
      filters={find.filters}
      base={related.tenant ? NO_FILTERS : [scope]}
      onFiltersChange={(next) => {
        find.setFilters(next);
        related.paging.setAt(FIRST_PAGE);
      }}
    >
      {framed}
    </ListFilters>
  );
}
