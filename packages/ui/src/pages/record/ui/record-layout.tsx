import { isRecord } from "@admigo/core/primitives";
import type { AdminResource, FieldDef, Query } from "@admigo/core";
import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  useRecord,
  useRelationParents,
  contextField,
  leadsWithEvent,
  listArchetypes,
  recordShape,
  relationResource,
  routeRelation,
} from "@/entities/resource";
import type { FindResource } from "@/entities/resource";
import { OutcomeTarget, PageInputProvider } from "@/features/edit-record";
import { useAdmin } from "@/shared/api";
import { recordSettings, ROUTE_PATHS, useSettings } from "@/shared/config";
import type { RecordShape } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { buttonVariants } from "@/shared/ui/shadcn";
import { RecordView } from "@/widgets/record-view";
import { RelatedTable } from "@/widgets/resource-table";
import { ChartView, EventRecordSummary, MapView } from "@/widgets/resource-views";

export interface RecordLayoutProps {
  readonly resource: string;
  readonly id: string;
  readonly shape?: RecordShape;
  readonly header?: ReactNode;
  readonly actionInput?: Readonly<Record<string, unknown>>;
  readonly actions?: ReactNode;
  readonly actionsPlacement?: "before-links" | "after-links";
  readonly feedback?: {
    readonly target: RefObject<HTMLElement | null>;
    readonly actions?: readonly string[];
  };
}

const PREVIEW_PAGE = { kind: "offset", page: 1, perPage: 50 } as const;
const ROUTE_PAGE = { kind: "offset", page: 1, perPage: 100 } as const;

function scoped(field: string, id: string | number): Query {
  return { filters: [{ field, op: "eq", value: id }], sort: [], page: PREVIEW_PAGE };
}

function useFind(): FindResource {
  const admin = useAdmin();
  return (name) => admin.findResource(name)?.def;
}

function RouteMap({
  resource,
  id,
  className,
}: {
  readonly resource: AdminResource;
  readonly id: string | number;
  readonly className: string;
}): ReactElement | null {
  const find = useFind();
  const route = routeRelation(resource.def, find);
  const [key] = useRelationParents(resource, id, route === undefined ? [] : [route.relation]);
  if (route === undefined || key === undefined) return null;
  return (
    <MapView
      resource={route.relation.resource}
      query={{
        filters: [{ field: route.relation.foreignKey, op: "eq", value: key }],
        sort: [{ field: route.order.name, dir: "asc" }],
        page: ROUTE_PAGE,
      }}
      list={false}
      route
      className={className}
    />
  );
}

function headerOf(
  resource: AdminResource,
  id: string,
  shape: RecordShape,
  find: FindResource,
): ReactNode {
  const { def } = resource;
  if (shape !== "asset") {
    return routeRelation(def, find) === undefined ? undefined : (
      <RouteMap
        resource={resource}
        id={id}
        className="h-64 flex-none overflow-hidden rounded-lg border border-border [--map-min-height:0px]"
      />
    );
  }
  const charts = (def.relations ?? []).filter((relation) => {
    const target = find(relation.resource);
    return (
      relation.kind === "hasMany" &&
      target !== undefined &&
      listArchetypes(target, find).includes("chart")
    );
  });
  return (
    <div data-slot="asset-header" className="flex flex-col border-y border-border">
      <MapView
        resource={def.name}
        query={scoped(def.idField, id)}
        list={false}
        className="h-64 flex-none [--map-min-height:0px]"
      />
      {charts.map((relation) => (
        <ChartView
          key={relation.name}
          resource={relation.resource}
          query={scoped(relation.foreignKey, id)}
          className="max-h-[28rem] flex-none border-t border-border"
        />
      ))}
    </div>
  );
}

function targetId(value: unknown, target: AdminResource): string | undefined {
  const id = isRecord(value) ? value[target.def.idField] : value;
  return typeof id === "string" || typeof id === "number" ? String(id) : undefined;
}

function ContextSection({
  target,
  linked,
  name,
}: {
  readonly target: AdminResource;
  readonly linked: string;
  readonly name: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <section data-slot="record-context" aria-label={name} className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-text-strong">{name}</h2>
        <Link
          to={ROUTE_PATHS.record}
          params={{ resource: target.def.name, id: linked }}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {t(($) => $.record.openPage)}
        </Link>
      </div>
      <div className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-border">
        <RouteMap
          resource={target}
          id={linked}
          className="h-56 flex-none border-b border-border [--map-min-height:0px]"
        />
        <RecordView resource={target} id={linked} variant="embedded" />
      </div>
    </section>
  );
}

function ContextRecord({
  resource,
  id,
  field,
}: {
  readonly resource: AdminResource;
  readonly id: string;
  readonly field: FieldDef;
}): ReactElement | null {
  const admin = useAdmin();
  const label = useLabel();
  const { record } = useRecord(resource, id);
  const target = admin.findResource(relationResource(field));
  if (target === undefined || !target.def.operations.get || !isRecord(record)) return null;
  const linked = targetId(record[field.name], target);
  if (linked === undefined) return null;
  return <ContextSection target={target} linked={linked} name={label.field(resource.def, field)} />;
}

export function RecordLayout({
  resource: name,
  id,
  shape,
  header,
  actionInput,
  actions,
  actionsPlacement,
  feedback,
}: RecordLayoutProps): ReactElement | null {
  const admin = useAdmin();
  const navigate = useNavigate();
  const label = useLabel();
  const find = useFind();
  const { records } = useSettings();
  const resource = admin.findResource(name);
  if (resource === undefined) return null;
  const own = headerOf(
    resource,
    id,
    recordShape(resource.def, find, shape ?? recordSettings(records, name).shape),
    find,
  );
  const context = contextField(resource.def, find);
  const event = leadsWithEvent(resource.def, find) ? (
    <EventRecordSummary
      resource={resource}
      id={id}
      renderTarget={({ resource: target, id: linked }) =>
        target.def.operations.get ? (
          <ContextSection
            target={target}
            linked={String(linked)}
            name={label.resourceOne(target.def) ?? label.resource(target.def)}
          />
        ) : null
      }
    />
  ) : undefined;
  const top =
    header === undefined && own === undefined && event === undefined ? undefined : (
      <>
        {own}
        {event}
        {header}
      </>
    );
  const view = (
    <RecordView
      resource={resource}
      id={id}
      variant="page"
      {...(shape === undefined ? {} : { shape })}
      {...(top === undefined ? {} : { header: top })}
      authored={header !== undefined}
      {...(actions === undefined ? {} : { actions })}
      {...(actionsPlacement === undefined ? {} : { actionsPlacement })}
      {...(context === undefined
        ? {}
        : { context: <ContextRecord resource={resource} id={id} field={context} /> })}
      related={(relation, limit, scope, more) => (
        <RelatedTable
          key={scope === undefined ? relation.name : `${scope.parent.def.name}:${relation.name}`}
          parent={scope?.parent ?? resource}
          parentId={scope?.parentId ?? id}
          relation={relation}
          limit={limit}
          {...(scope === undefined
            ? {}
            : { title: scope.title, activeId: scope.activeId, most: scope.most })}
          {...(more === undefined ? {} : { more })}
          onOpen={(child, target) =>
            void navigate({ to: ROUTE_PATHS.record, params: { resource: child, id: target } })
          }
        />
      )}
    />
  );
  return (
    <PageInputProvider value={actionInput}>
      {feedback === undefined ? (
        view
      ) : (
        <OutcomeTarget
          target={feedback.target}
          {...(feedback.actions === undefined ? {} : { actions: feedback.actions })}
        >
          {view}
        </OutcomeTarget>
      )}
    </PageInputProvider>
  );
}
