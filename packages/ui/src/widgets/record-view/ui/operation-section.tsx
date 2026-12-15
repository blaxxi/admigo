import { isEmptyValue } from "@admigo/core/primitives";
import type { Admin, ResourceDef, Id } from "@admigo/core";
import { useCallback, useMemo } from "react";
import { get } from "es-toolkit/compat";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { invokeInput } from "@/features/edit-record";
import { useAdmin, useEndpoint } from "@/shared/api";
import { useSettings } from "@/shared/config";
import type { OperationSectionSource, SectionRender } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { idOf } from "@/shared/lib";
import { TileFailed } from "@/shared/ui/data";
import { Skeleton } from "@/shared/ui/shadcn";
import { valueField, recordLayout } from "../model/layout";
import type { RecordLayout, SectionKind } from "../model/layout";
import { Section } from "./record-header";
import { useRelatedList } from "@/shared/ui/record-preview";
import { EmptyState } from "@/shared/ui/states";
import { SectionView } from "./section-view";
import { cn } from "cn";
import type { SectionPreviewProps } from "@/shared/ui/record-preview";

type Row = Readonly<Record<string, unknown>>;

const RENDER_KIND = {
  facts: "object",
  table: "items",
  list: "list",
} as const satisfies Readonly<Record<SectionRender, SectionKind>>;

const SECTION_SKELETON_ROWS = 3;

function useOperationValue(def: ResourceDef, record: Row, source: OperationSectionSource) {
  const admin = useAdmin();
  const operation = admin.config.operations.find((candidate) => candidate.id === source.operation);
  if (operation === undefined) {
    throw new Error(`Record section: there is no operation "${source.operation}".`);
  }
  const id = idOf(record[def.idField]);
  const input =
    id === undefined ? undefined : invokeInput(operation, { kind: "record", id, record }, {});
  const { path } = source;
  const select = useCallback(
    (raw: unknown): unknown => (path === undefined ? raw : get(raw, path)),
    [path],
  );
  const state = useEndpoint(source.operation, {
    ...(input?.path === undefined ? {} : { path: input.path }),
    enabled: id !== undefined,
    select,
  });
  return { operation, state };
}

function relationRead(admin: Admin, def: ResourceDef, operation: string) {
  const path = admin.config.operations.find((candidate) => candidate.id === operation)?.path;
  const found = admin.resources.flatMap((resource) =>
    (resource.def.relations ?? [])
      .filter((relation) => relation.operationId === operation)
      .map((relation) => ({
        resource,
        relation,
        rank:
          (resource.def === def ? 0 : 2) +
          (admin.resources.some(
            (child) => child.def.name === relation.resource && child.def.path === path,
          )
            ? 0
            : 1),
      })),
  );
  return found.toSorted((a, b) => a.rank - b.rank)[0];
}

interface OperationSectionViewProps {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly source: OperationSectionSource;
  readonly limit: number;
}

function OperationSectionView(props: OperationSectionViewProps): ReactNode {
  const admin = useAdmin();
  const related = useRelatedList();
  const { def, record, source, limit } = props;
  const read = relationRead(admin, def, source.operation);
  const id = idOf(record[def.idField]);
  if (read === undefined || related === undefined) return <AnswerSection {...props} />;
  if (id === undefined) return null;
  const { relation } = read;
  return related({
    parent: read.resource,
    parentId: String(id),
    ...(read.resource.def === def ? {} : { parentKey: String(id) }),
    relation: {
      ...relation,
      ...(source.showEmpty === undefined ? {} : { showEmpty: source.showEmpty }),
      ...(source.columns === undefined ? {} : { columns: source.columns }),
    },
    limit,
    ...(source.label === undefined ? {} : { title: source.label }),
  });
}

function AnswerSection({
  def,
  layout,
  record,
  source,
  limit,
}: OperationSectionViewProps): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const admin = useAdmin();
  const { operation, state } = useOperationValue(def, record, source);
  const title = source.label ?? label.operation(operation);
  if (state.status === "error") {
    return (
      <Section title={title}>
        <TileFailed retry={state.refetch} />
      </Section>
    );
  }
  if (state.status === "loading") {
    return (
      <Section title={title}>
        <span aria-busy className="flex flex-col gap-2">
          {Array.from({ length: SECTION_SKELETON_ROWS }, (_, index) => (
            <Skeleton key={index} className="h-4 w-full max-w-72" />
          ))}
        </span>
      </Section>
    );
  }
  if (isEmptyValue(state.data)) {
    if (source.showEmpty !== true) return null;
    return (
      <Section title={title}>
        <EmptyState
          title={source.empty?.title ?? t(($) => $.record.nothingYet)}
          {...(source.empty?.description === undefined
            ? {}
            : { description: source.empty.description })}
          className="rounded-lg border border-border-subtle"
        />
      </Section>
    );
  }
  const has = (name: string) => admin.findResource(name) !== undefined;
  const field = valueField(source.path ?? source.operation, title, state.data, has);
  return (
    <SectionView
      def={def}
      layout={layout}
      record={record}
      section={{ field, kind: RENDER_KIND[source.render ?? "facts"] }}
      value={state.data}
      limit={limit}
    />
  );
}

export function OperationSections({
  def,
  layout,
  record,
  limit,
  pick,
}: {
  readonly def: ResourceDef;
  readonly layout: RecordLayout;
  readonly record: Row;
  readonly limit: number;
  readonly pick: (name: string) => boolean;
}): ReactElement {
  const { sections } = useSettings();
  return (
    <>
      {(sections?.[def.name]?.reads ?? []).map((source, index) =>
        pick(source.operation) ? (
          <OperationSectionView
            key={`${source.operation}:${source.path ?? ""}:${String(index)}`}
            def={def}
            layout={layout}
            record={record}
            source={source}
            limit={limit}
          />
        ) : null,
      )}
    </>
  );
}

export interface OperationSectionProps extends OperationSectionSource {
  readonly resource: string;
  readonly id: Id;
  readonly record?: Row;
  readonly limit?: number;
  readonly className?: string;
}

const SECTION_LIMIT = 8;
const PEEK_LIMIT = 5;

export function OperationSection({
  resource: name,
  id,
  record,
  limit = SECTION_LIMIT,
  className,
  ...source
}: OperationSectionProps): ReactElement {
  const admin = useAdmin();
  const { statuses } = useSettings();
  const resource = admin.findResource(name);
  if (resource === undefined) throw new Error(`OperationSection: there is no resource "${name}".`);
  const { def } = resource;
  const layout = useMemo(
    () => recordLayout(def, statuses, (target) => admin.findResource(target)?.def),
    [def, statuses, admin],
  );
  return (
    <div data-slot="operation-section" className={cn("flex min-w-0 flex-col", className)}>
      <OperationSectionView
        def={def}
        layout={layout}
        record={record ?? { [def.idField]: id }}
        source={source}
        limit={limit}
      />
    </div>
  );
}

function SectionPeek({ resource, record, source }: SectionPreviewProps): ReactElement {
  const admin = useAdmin();
  const { statuses } = useSettings();
  const { def } = resource;
  const layout = useMemo(
    () => recordLayout(def, statuses, (target) => admin.findResource(target)?.def),
    [def, statuses, admin],
  );
  return (
    <div data-slot="field-peek" className="flex min-w-0 flex-col">
      <OperationSectionView
        def={def}
        layout={layout}
        record={record}
        source={source}
        limit={PEEK_LIMIT}
      />
    </div>
  );
}

export function renderSectionPeek(props: SectionPreviewProps): ReactElement {
  return <SectionPeek {...props} />;
}
