import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Id, ResourceDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  recordQuery,
  useRecord,
  dataShape,
  CellSurfaceScope,
  featuredRelations,
  isPerson,
  listArchetypes,
  recordShape,
  selfParent,
  useIdName,
  useRecordFace,
  recordRelations,
  useListedRelations,
  useRelationNames,
  useRecordHeading,
} from "@/entities/resource";
import { useTenancy } from "@/entities/tenant";
import { useAdmin } from "@/shared/api";
import { recordSettings, useSettings } from "@/shared/config";
import type { RecordShape } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { Skeleton } from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";
import { railPlan, recordLayout, scopedTitle, siblingRelations } from "../model/layout";
import type { RecordLayout, SectionKind } from "../model/layout";
import {
  RecordActionBar,
  RecordActions,
  RecordBarScope,
  NO_PAGE_ACTIONS,
  RecordPageActions,
} from "./record-actions";
import type { ActionsPlacement } from "./record-actions";
import { RecordNotices } from "./record-notices";
import { Sections } from "./record-body";
import { Timeline } from "./record-timeline";
import { KeyNumbers } from "./key-numbers";
import { RecordRail } from "./record-rail";
import { relatedTarget } from "../model/related-target";
import { KeyedTarget } from "./related-target";
import { SHAPED } from "./record-shapes";
import { TabbedLayout } from "./record-tabs";
import { useRailPlan } from "../model/use-rail-plan";
import { Facts, TitleLine } from "./record-header";
import type { RecordVariant } from "./record-header";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];
type Row = Readonly<Record<string, unknown>>;

export interface RelatedScope {
  readonly parent: AdminResource;
  readonly parentId: string;
  readonly title: string;
  readonly activeId: string;
  readonly most: number;
}

export interface RelatedMore {
  readonly label: string;
  readonly onOpen: () => void;
}

export type RelatedSlot = (
  relation: RelationDef,
  limit: number,
  scope?: RelatedScope,
  more?: RelatedMore,
) => ReactNode;

export interface RecordViewProps {
  readonly resource: AdminResource;
  readonly id: string;
  readonly variant: RecordVariant;
  readonly related?: RelatedSlot;
  readonly actionsHost?: HTMLElement | null;
  readonly shape?: RecordShape;
  readonly header?: ReactNode;
  readonly context?: ReactNode;
  readonly authored?: boolean;
  readonly actions?: ReactNode;
  readonly actionsPlacement?: ActionsPlacement;
}

const PAGE_LIMIT = 8;
const SIBLINGS_MOST = 100;
const LONE_LIMIT = 10;
const CONTEXT_LISTS = 2;
const STRUCTURED: readonly SectionKind[] = ["gallery", "items", "list", "object"];
const PROSE: readonly SectionKind[] = ["text"];
const CHILDREN = "children";
const PEEK_LIMIT = 5;

function useLayout(def: ResourceDef): RecordLayout {
  const { statuses } = useSettings();
  const admin = useAdmin();
  return useMemo(
    () => recordLayout(def, statuses, (name) => admin.findResource(name)?.def),
    [def, statuses, admin],
  );
}

const LOADING_LINES = 6;
const LOADING_FACTS = 4;
const RAIL_LINES = 4;

function PageLoading({
  def,
  layout,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
}): ReactElement {
  const { t } = useTranslation();
  const { records } = useSettings();
  const own = recordSettings(records, def.name);
  const facts = own.facts?.length ?? Math.min(layout.facts.length, LOADING_FACTS);
  const tabs = own.tabs ?? [];
  const columns = own.loading?.columns;
  return (
    <div
      aria-busy
      data-slot="record-skeleton"
      className="grid flex-1 auto-rows-max content-start min-[1100px]:grid-cols-[minmax(0,1fr)_340px]"
    >
      <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
      <div className="flex min-w-0 flex-col gap-3 border-b border-border p-(--gutter) min-[1100px]:col-span-2">
        <Skeleton className="h-7 w-56 max-w-full" />
        {facts === 0 ? null : (
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {Array.from({ length: facts }, (_, index) => (
              <div key={index} data-slot="record-skeleton-fact" className="flex flex-col gap-1.5">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        )}
        {tabs.length === 0 ? null : (
          <div className="flex gap-4 pt-1">
            {tabs.map((tab) => (
              <Skeleton key={tab.id} data-slot="record-skeleton-tab" className="h-5 w-20" />
            ))}
          </div>
        )}
      </div>
      {columns === undefined ? null : (
        <div
          className="grid min-w-0 gap-4 p-(--gutter) max-[1099px]:grid-cols-1! min-[1100px]:col-span-2"
          style={{ gridTemplateColumns: columns.join(" ") }}
        >
          {columns.map((column, index) => (
            <Skeleton
              key={`${column}-${String(index)}`}
              data-slot="record-skeleton-column"
              className="h-96 w-full rounded-lg max-[1099px]:not-first:hidden"
            />
          ))}
        </div>
      )}
      {columns !== undefined ? null : (
        <div className="flex min-w-0 flex-col gap-2 p-(--gutter)">
          {Array.from({ length: LOADING_LINES }, (_, index) => (
            <Skeleton key={index} className="h-4 w-full max-w-160" />
          ))}
        </div>
      )}
      {columns !== undefined ? null : (
        <div
          data-slot="record-skeleton-rail"
          className="flex min-w-0 flex-col gap-3 p-(--gutter) max-[1099px]:hidden min-[1100px]:border-s min-[1100px]:border-border"
        >
          {Array.from({ length: RAIL_LINES }, (_, index) => (
            <div key={index} className="flex flex-col gap-1.5">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-4 w-40" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function RecordLoading(): ReactElement {
  const { t } = useTranslation();
  return (
    <div aria-busy data-slot="record-skeleton" className="flex flex-col gap-4 p-4">
      <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-4 w-80 max-w-full" />
      <div className="flex flex-col gap-2 pt-4">
        {Array.from({ length: LOADING_LINES }, (_, index) => (
          <Skeleton key={index} className="h-4 w-full max-w-96" />
        ))}
      </div>
    </div>
  );
}

function RelatedLists({
  def,
  related,
  limit,
}: {
  readonly def: ResourceDef;
  readonly related: RelatedSlot | undefined;
  readonly limit: number;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const relations = useListedRelations(def);
  if (related === undefined) return null;
  const parent = selfParent(def);
  const hidden = def.hiddenRelations ?? [];
  const children: readonly RelationDef[] =
    parent === undefined ||
    !def.operations.list ||
    hidden.includes(def.name) ||
    hidden.includes(CHILDREN)
      ? []
      : [
          {
            name: CHILDREN,
            label: t(($) => $.record.nested, { resource: label.resourceInline(def) }),
            resource: def.name,
            foreignKey: parent.name,
            kind: "hasMany",
          },
        ];
  const lists = [...children, ...relations];
  const lone = lists.length === 1 && limit === PAGE_LIMIT;
  return <>{lists.map((relation) => related(relation, lone ? LONE_LIMIT : limit))}</>;
}

function SiblingList({
  resource,
  field,
  record,
  id,
  related,
}: {
  readonly resource: AdminResource;
  readonly field: FieldDef;
  readonly record: Row;
  readonly id: string;
  readonly related: RelatedSlot;
}): ReactNode {
  const admin = useAdmin();
  const found = relatedTarget(admin, resource.def, field, record);
  if (found === undefined || field.name === resource.def.idField) return null;
  const relation = recordRelations(
    found.target.def,
    admin.resources.map((candidate) => candidate.def),
  ).find(
    (candidate) =>
      candidate.kind === "hasMany" &&
      candidate.resource === resource.def.name &&
      candidate.foreignKey === found.key,
  );
  if (relation === undefined) return null;
  return (
    <KeyedTarget found={found}>
      {(targetId) => (
        <SiblingTitle
          resource={resource}
          target={found.target}
          targetId={targetId}
          embedded={record[field.name]}
        >
          {(name) =>
            related(relation, PAGE_LIMIT, {
              parent: found.target,
              parentId: String(targetId),
              title: name,
              activeId: id,
              most: SIBLINGS_MOST,
            })
          }
        </SiblingTitle>
      )}
    </KeyedTarget>
  );
}

function contextRelations(
  parent: ResourceDef,
  own: string,
  hidden: ReadonlySet<string>,
  find: (name: string) => ResourceDef | undefined,
  all: readonly ResourceDef[],
): readonly RelationDef[] {
  const relations = recordRelations(parent, all);
  const featured = featuredRelations({ ...parent, relations }, find);
  const pivots = new Set(relations.map((relation) => relation.through));
  const archetypes = (relation: RelationDef) => {
    const target = find(relation.resource);
    return target === undefined ? [] : listArchetypes(target, find);
  };
  const candidates = relations.filter(
    (relation) =>
      !hidden.has(relation.name) &&
      !hidden.has(relation.resource) &&
      relation.resource !== own &&
      relation.through !== own &&
      !pivots.has(relation.resource) &&
      archetypes(relation)[0] !== "feed",
  );
  const rank = (relation: RelationDef): number => {
    if (archetypes(relation).includes("chart")) return 0;
    if (relation.kind === "manyToMany") return 1;
    if (featured.has(relation.name)) return 2;
    return archetypes(relation).includes("board") ? 3 : 4;
  };
  return candidates.toSorted((left, right) => rank(left) - rank(right));
}

function hidesOwnList(def: ResourceDef, all: readonly ResourceDef[]): boolean {
  if ((def.hiddenOwnRelations ?? []).length > 0) return true;
  const hidden = new Set(def.hiddenRelations);
  return recordRelations({ ...def, hiddenRelations: [] }, all).some(
    (relation) => hidden.has(relation.name) || hidden.has(relation.resource),
  );
}

function isEvent(def: ResourceDef, find: (name: string) => ResourceDef | undefined): boolean {
  return listArchetypes(def, find)[0] === "feed";
}

function ContextLists({
  resource,
  fields,
  record,
  id,
  title,
  related,
}: {
  readonly resource: AdminResource;
  readonly fields: readonly FieldDef[];
  readonly record: Row;
  readonly id: string;
  readonly title: string;
  readonly related: RelatedSlot;
}): ReactNode {
  const admin = useAdmin();
  const tenancy = useTenancy();
  const find = (name: string) => admin.findResource(name)?.def;
  const parents = fields.flatMap((field) => {
    const found = relatedTarget(admin, resource.def, field, record);
    return found === undefined ? [] : [{ field, ...found }];
  });
  const event = isEvent(resource.def, find);
  const subjects = parents.filter(
    (parent) =>
      parent.target.def.name !== tenancy?.resource.def.name &&
      !(event && isPerson(parent.target.def)),
  );
  const lists = (subjects.length > 0 || event ? subjects : parents)
    .flatMap((parent) =>
      contextRelations(
        parent.target.def,
        resource.def.name,
        new Set(resource.def.hiddenRelations),
        find,
        admin.resources.map((candidate) => candidate.def),
      ).map((relation) => ({
        parent,
        relation,
      })),
    )
    .slice(0, CONTEXT_LISTS);
  return lists.map(({ parent, relation }) => (
    <KeyedTarget key={`${parent.field.name}:${relation.name}`} found={parent}>
      {(parentId) => (
        <ContextList
          parent={parent.target}
          parentId={parentId}
          embedded={record[parent.field.name]}
          relation={relation}
          id={id}
          own={title}
          related={related}
        />
      )}
    </KeyedTarget>
  ));
}

function ContextList({
  parent,
  parentId,
  embedded,
  relation,
  id,
  own,
  related,
}: {
  readonly parent: AdminResource;
  readonly parentId: Id;
  readonly embedded: unknown;
  readonly relation: RelationDef;
  readonly id: string;
  readonly own: string;
  readonly related: RelatedSlot;
}): ReactNode {
  const { t } = useTranslation();
  const names = useRelationNames(parent.def);
  const recordFace = useRecordFace();
  const query = useQuery({
    ...recordQuery(parent, parentId),
    enabled: parent.def.operations.get && !isRecord(embedded),
  });
  const row = isRecord(embedded) ? embedded : isRecord(query.data) ? query.data : undefined;
  if (row === undefined) return null;
  const name = recordFace(parent.def, { [parent.def.idField]: parentId, ...row }).title;
  const title = scopedTitle(
    names.get(relation.name) ?? relation.label,
    name,
    own,
    (resource, label) => t(($) => $.record.scoped, { resource, name: label }),
  );
  return related(relation, PAGE_LIMIT, {
    parent,
    parentId: String(parentId),
    title,
    activeId: id,
    most: SIBLINGS_MOST,
  });
}

function SiblingTitle({
  resource,
  target,
  targetId,
  embedded,
  children,
}: {
  readonly resource: AdminResource;
  readonly target: AdminResource;
  readonly targetId: Id;
  readonly embedded: unknown;
  readonly children: (title: string) => ReactNode;
}): ReactNode {
  const { t } = useTranslation();
  const label = useLabel();
  const recordFace = useRecordFace();
  const query = useQuery({
    ...recordQuery(target, targetId),
    enabled: target.def.operations.get && !isRecord(embedded),
  });
  const row = isRecord(embedded) ? embedded : isRecord(query.data) ? query.data : undefined;
  const name =
    row === undefined
      ? undefined
      : recordFace(target.def, { [target.def.idField]: targetId, ...row }).title;
  if (name === undefined) return null;
  return children(t(($) => $.record.scoped, { resource: label.resource(resource.def), name }));
}

function PageLayout({
  resource,
  id,
  record,
  layout,
  title,
  related,
  header,
  context,
  authored,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly layout: RecordLayout;
  readonly title: string;
  readonly related: RelatedSlot | undefined;
  readonly header: ReactNode;
  readonly context: ReactNode;
  readonly authored: boolean;
}): ReactElement {
  const { def } = resource;
  const admin = useAdmin();
  const plan = useRailPlan(def, layout);
  const find = (name: string) => admin.findResource(name)?.def;
  const relations = useListedRelations(def);
  const placed = useSettings().sections?.[def.name];
  const bare =
    relations.length === 0 &&
    !authored &&
    !hidesOwnList(
      def,
      admin.resources.map((candidate) => candidate.def),
    ) &&
    (placed?.add ?? []).length === 0 &&
    (placed?.reads ?? []).length === 0;
  return (
    <article data-slot="record-page" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="grid flex-1 auto-rows-max content-start min-[1100px]:grid-cols-[minmax(0,1fr)_auto] min-[1100px]:grid-rows-[auto_1fr] min-[1100px]:content-stretch min-[1100px]:has-[>[data-main]:empty]:grid-cols-1 min-[1100px]:has-[>[data-main]:empty]:grid-rows-[auto_auto] min-[1100px]:has-[>[data-main]:empty]:content-start">
        <header className="flex min-w-0 flex-col gap-3 border-b border-border p-(--gutter)">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
            <TitleLine
              resource={resource}
              layout={layout}
              record={record}
              variant="page"
              heading={title}
            />
            <RecordActions resource={resource} id={id} title={title} record={record} />
          </div>
          <Facts
            def={def}
            layout={{ ...layout, status: undefined, facts: plan.facts }}
            record={record}
          />
          <KeyNumbers resource={def.name} id={id} />
          <div className="flex flex-col gap-5 pt-1 empty:hidden [[data-slot=key-numbers]:has(>div:not(:empty))+&]:-mt-2">
            <Sections
              def={def}
              layout={layout}
              record={record}
              limit={PAGE_LIMIT}
              kinds={PROSE}
              heading={title}
            />
          </div>
        </header>
        <div
          data-panel
          data-main
          className="flex min-w-0 flex-col gap-5 p-(--gutter) peer empty:hidden min-[1100px]:col-start-1 min-[1100px]:row-start-2"
        >
          {header}
          {context}
          <Sections
            def={def}
            layout={layout}
            record={record}
            limit={PAGE_LIMIT}
            kinds={STRUCTURED}
          />
          <Timeline def={def} layout={layout} record={record} limit={PAGE_LIMIT} />
          <RelatedLists def={def} related={related} limit={PAGE_LIMIT} />
          {related === undefined || !bare ? null : (
            <ContextLists
              resource={resource}
              fields={plan.relations}
              record={record}
              id={id}
              title={title}
              related={related}
            />
          )}
          {related === undefined
            ? null
            : siblingRelations(def, plan.relations, find).map((field) => (
                <SiblingList
                  key={field.name}
                  resource={resource}
                  field={field}
                  record={record}
                  id={id}
                  related={related}
                />
              ))}
        </div>
        <aside
          data-panel
          data-slot="record-rail-panel"
          className="flex flex-col gap-5 border-border p-(--gutter) not-has-[>*>*]:hidden max-[1099px]:border-t max-[1099px]:peer-empty:border-t-0 min-[1100px]:col-start-2 min-[1100px]:row-span-2 min-[1100px]:row-start-1 min-[1100px]:w-85 min-[1100px]:border-s min-[1100px]:peer-empty:col-start-1 min-[1100px]:peer-empty:w-auto min-[1100px]:peer-empty:row-span-1 min-[1100px]:peer-empty:row-start-2 min-[1100px]:peer-empty:border-s-0 peer-empty:[&>[data-slot=record-rail]]:grid peer-empty:[&>[data-slot=record-rail]]:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] peer-empty:[&>[data-slot=record-rail]]:items-start peer-empty:[&>[data-slot=record-rail]]:gap-x-8"
        >
          <Sections
            def={def}
            layout={layout}
            record={record}
            limit={PAGE_LIMIT}
            kinds={[]}
            column="side"
          />
          <RecordRail
            resource={resource}
            layout={layout}
            plan={plan}
            record={record}
            variant="page"
          />
        </aside>
      </div>
    </article>
  );
}

function PeekLayout({
  resource,
  id,
  record,
  layout,
  title,
  related,
  actionsHost,
  header,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly layout: RecordLayout;
  readonly title: string;
  readonly related: RelatedSlot | undefined;
  readonly actionsHost: HTMLElement | null | undefined;
  readonly header: ReactNode;
}): ReactElement {
  const { def } = resource;
  const plan = useRailPlan(def, layout);
  return (
    <div data-slot="record-peek" data-panel className="flex flex-col gap-6 p-(--gutter)">
      <div className="flex flex-col gap-3">
        <TitleLine
          resource={resource}
          layout={layout}
          record={record}
          variant="peek"
          heading={title}
        />
        <Facts
          def={def}
          layout={{ ...layout, status: undefined, facts: plan.facts }}
          record={record}
        />
        <KeyNumbers resource={def.name} id={id} />
        {actionsHost === undefined ? (
          <RecordActions resource={resource} id={id} title={title} record={record} />
        ) : actionsHost === null ? null : (
          createPortal(
            <RecordActions resource={resource} id={id} title={title} record={record} />,
            actionsHost,
          )
        )}
      </div>
      {header}
      <Sections
        def={def}
        layout={layout}
        record={record}
        limit={PEEK_LIMIT}
        kinds={PROSE}
        heading={title}
      />
      <Sections def={def} layout={layout} record={record} limit={PEEK_LIMIT} kinds={STRUCTURED} />
      <Sections
        def={def}
        layout={layout}
        record={record}
        limit={PEEK_LIMIT}
        kinds={[]}
        column="side"
      />
      <RecordRail resource={resource} layout={layout} plan={plan} record={record} variant="peek" />
      <Timeline def={def} layout={layout} record={record} limit={PEEK_LIMIT} />
      <RelatedLists def={def} related={related} limit={PEEK_LIMIT} />
    </div>
  );
}

const EMBEDDED_FACTS = 8;

function EmbeddedLayout({
  resource,
  id,
  record,
  layout,
  title,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly record: Row;
  readonly layout: RecordLayout;
  readonly title: string;
}): ReactElement {
  const { def } = resource;
  const plan = useRailPlan(def, layout);
  const facts = [...plan.facts, ...plan.relations, ...plan.details].slice(0, EMBEDDED_FACTS);
  return (
    <div
      data-slot="record-embedded"
      className="flex min-w-0 flex-col gap-3 p-(--gutter) [&_[data-slot=facts]]:ms-0 [&_[data-slot=facts]>:first-child]:border-s-0 [&_[data-slot=facts]>:first-child]:ps-0"
    >
      <TitleLine
        resource={resource}
        layout={layout}
        record={record}
        variant="embedded"
        heading={title}
      />
      <Facts def={def} layout={{ ...layout, status: undefined, facts }} record={record} />
      <KeyNumbers resource={def.name} id={id} />
    </div>
  );
}

function useShape(resource: AdminResource, wanted: RecordShape | undefined) {
  const admin = useAdmin();
  const { records } = useSettings();
  const { def } = resource;
  return useMemo(() => {
    const find = (name: string) => admin.findResource(name)?.def;
    const threadOf = (def.relations ?? []).find((relation) => {
      const target = find(relation.resource);
      return (
        relation.kind === "hasMany" &&
        target !== undefined &&
        listArchetypes(target, find)[0] === "feed"
      );
    });
    return {
      shape: recordShape(def, find, wanted ?? recordSettings(records, def.name).shape),
      data: dataShape(def, find),
      threadOf,
      tabbed: (recordSettings(records, def.name).tabs ?? []).length > 0,
    };
  }, [admin, def, records, wanted]);
}

export function RecordView({
  actions,
  actionsPlacement = "before-links",
  ...props
}: RecordViewProps): ReactElement {
  const page = useMemo(
    () => ({ node: actions ?? null, afterLinks: actionsPlacement === "after-links" }),
    [actions, actionsPlacement],
  );
  return (
    <RecordPageActions value={props.variant === "page" ? page : NO_PAGE_ACTIONS}>
      <CellSurfaceScope value="record">
        <ShapedRecord {...props} />
      </CellSurfaceScope>
    </RecordPageActions>
  );
}

function ShapedRecord({
  resource,
  id,
  variant,
  related,
  actionsHost,
  shape: wanted,
  header,
  context,
  authored = false,
}: Omit<RecordViewProps, "actions" | "actionsPlacement">): ReactElement {
  const shaped = useShape(resource, wanted);
  const admin = useAdmin();
  const { statuses, records } = useSettings();
  const { record, query } = useRecord(resource, id);
  const layout = useLayout(resource.def);
  const title = useTitle(resource, id, record);
  const { errorMessages, errorVariant = "page" } = recordSettings(records, resource.def.name);
  if (record === undefined) {
    if (query.error !== null) {
      return (
        <div
          className={
            errorVariant === "alert"
              ? "flex min-w-0 flex-col p-(--gutter)"
              : "flex flex-1 items-center justify-center p-6"
          }
        >
          <ErrorState
            error={query.error}
            level={variant === "page" ? 1 : 2}
            variant={errorVariant}
            onRetry={() => void query.refetch()}
            {...(errorMessages === undefined ? {} : { messages: errorMessages })}
          />
        </div>
      );
    }
    return variant === "page" ? (
      <PageLoading def={resource.def} layout={layout} />
    ) : (
      <RecordLoading />
    );
  }
  const row: Row = isRecord(record) ? record : {};
  const noticed = (
    <>
      <RecordNotices resource={resource} id={id} record={row} />
      {header}
    </>
  );
  const Shaped =
    variant !== "page"
      ? undefined
      : shaped.tabbed && shaped.shape !== "profile"
        ? TabbedLayout
        : SHAPED[shaped.shape];
  const barred =
    variant === "page" && recordSettings(records, resource.def.name).actionBar !== undefined;
  const bar = barred ? (
    <RecordActionBar resource={resource} id={id} title={title} record={row} />
  ) : null;
  if (Shaped !== undefined)
    return (
      <RecordBarScope value={barred}>
        <Shaped
          resource={resource}
          id={id}
          record={row}
          layout={layout}
          shape={shaped.data}
          title={title}
          related={
            related === undefined
              ? undefined
              : (relation, limit, more) => related(relation, limit, undefined, more)
          }
          threadOf={shaped.threadOf}
          header={noticed}
          siblings={
            related === undefined
              ? undefined
              : siblingRelations(
                  resource.def,
                  railPlan(resource.def, layout, statuses).relations,
                  (name) => admin.findResource(name)?.def,
                ).map((field) => (
                  <SiblingList
                    key={field.name}
                    resource={resource}
                    field={field}
                    record={row}
                    id={id}
                    related={related}
                  />
                ))
          }
        />
        {bar}
      </RecordBarScope>
    );
  if (variant === "page")
    return (
      <RecordBarScope value={barred}>
        <PageLayout
          resource={resource}
          id={id}
          record={row}
          layout={layout}
          title={title}
          related={related}
          header={noticed}
          context={context}
          authored={authored}
        />
        {bar}
      </RecordBarScope>
    );
  if (variant === "embedded")
    return (
      <EmbeddedLayout resource={resource} id={id} record={row} layout={layout} title={title} />
    );
  return (
    <PeekLayout
      resource={resource}
      id={id}
      record={row}
      layout={layout}
      title={title}
      related={related}
      actionsHost={actionsHost}
      header={noticed}
    />
  );
}

function useTitle(resource: AdminResource, id: string, record: unknown): string {
  const heading = useRecordHeading(resource.def, isRecord(record) ? record : undefined);
  const idName = useIdName();
  return heading.name ?? idName(resource.def, id);
}

export function useRecordTitle(resource: AdminResource, id: string): string {
  const { record } = useRecord(resource, id);
  return useTitle(resource, id, record);
}
