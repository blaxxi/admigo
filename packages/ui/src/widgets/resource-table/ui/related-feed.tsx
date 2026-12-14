import type { AdminResource, Query, ResourceDef } from "@admigo/core";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  relatedQuery,
  Cell,
  defaultQuery,
  RecordLine,
  rowKey,
  searchFor,
  ThreadEntry,
  usePermissions,
} from "@/entities/resource";
import { useCreateFailure, useCreateRecord } from "@/features/edit-record";
import { ROUTE_PATHS } from "@/shared/config";
import { useLabel } from "@/shared/i18n";
import { CountBadge } from "@/shared/ui/data";
import { Button, FieldError, Skeleton, Textarea } from "@/shared/ui/shadcn";
import type { FeedPlan } from "../model/feed";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];
type Row = Readonly<Record<string, unknown>>;

export interface RelatedFeedProps {
  readonly parent: AdminResource;
  readonly parentId: string;
  readonly relation: RelationDef;
  readonly child: AdminResource;
  readonly plan: FeedPlan;
  readonly limit: number;
  readonly title: string;
}

const NO_ROWS: readonly Row[] = [];

function Entry({
  child,
  plan,
  row,
}: {
  readonly child: AdminResource;
  readonly plan: FeedPlan;
  readonly row: Row;
}): ReactElement {
  const author = row[plan.author.name];
  return (
    <ThreadEntry
      speaker={
        typeof author === "string" || typeof author === "number" ? (
          <RecordLine resource={plan.authors} value={author} size={20} />
        ) : null
      }
      time={<Cell def={child.def} field={plan.time} record={row} />}
      body={String(row[plan.body.name] ?? "")}
    />
  );
}

function Composer({
  child,
  plan,
  relation,
  parentId,
}: {
  readonly child: AdminResource;
  readonly plan: FeedPlan;
  readonly relation: RelationDef;
  readonly parentId: string;
}): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const id = useId();
  const [text, setText] = useState("");
  const create = useCreateRecord(child);
  const refused = useCreateFailure(child.def);
  const item = label.resourceOneInline(child.def);
  const blank = text.trim() === "";
  const invalid = refused.invalid(plan.body.name);
  return (
    <form
      data-slot="feed-composer"
      className="flex flex-col items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (blank) return;
        const data = { [relation.foreignKey]: parentId, [plan.body.name]: text.trim() };
        refused.clear();
        void create
          .mutateAsync({ data })
          .then(() => setText(""))
          .catch((error: unknown) => refused.report(error, data));
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label.field(child.def, plan.body)}
      </label>
      <Textarea
        id={id}
        value={text}
        rows={2}
        placeholder={
          item === undefined
            ? t(($) => $.feed.placeholderPlain)
            : t(($) => $.feed.placeholder, { item })
        }
        aria-invalid={invalid || undefined}
        aria-describedby={refused.failure === undefined ? undefined : `${id}-error`}
        onChange={(event) => {
          setText(event.target.value);
          refused.clear();
        }}
        className="min-h-16"
      />
      {refused.failure === undefined ? null : (
        <FieldError id={`${id}-error`} className="self-start text-xs">
          {refused.failure.message}
        </FieldError>
      )}
      <Button type="submit" size="sm" disabled={blank || create.isPending}>
        {item === undefined ? t(($) => $.feed.sendPlain) : t(($) => $.feed.send, { item })}
      </Button>
    </form>
  );
}

export function RelatedFeed({
  parent,
  parentId,
  relation,
  child,
  plan,
  limit,
  title,
}: RelatedFeedProps): ReactElement {
  const { t } = useTranslation();
  const query: Query = useMemo(
    () => ({
      filters: [],
      sort: [{ field: plan.time.name, dir: "desc" }],
      page: { kind: "offset", page: 1, perPage: limit },
    }),
    [plan.time.name, limit],
  );
  const list = useQuery(relatedQuery(parent, parentId, relation.name, query));
  const creatable = usePermissions(child).create.allowed;
  const rows = list.data?.items ?? NO_ROWS;
  const total = list.data?.total;
  const shown = [...rows].reverse();
  const filtered: Query = {
    ...defaultQuery(child.def),
    filters: [{ field: relation.foreignKey, op: "eq", value: parentId }],
  };
  return (
    <section data-slot="related-feed" className="flex min-w-0 flex-col gap-3">
      <header className="flex h-7 items-center gap-2">
        <h2 className="text-base font-semibold text-text-strong">{title}</h2>
        {total === undefined ? null : <CountBadge value={total} />}
        {total === undefined || total <= rows.length || !child.def.operations.list ? null : (
          <Link
            to={ROUTE_PATHS.list}
            params={{ resource: child.def.name }}
            search={searchFor(child, filtered)}
            className="ms-auto rounded-sm text-sm font-medium text-text-secondary outline-none transition-colors duration-instant hover:text-text-strong focus-visible:focus-ring"
          >
            {t(($) => $.record.viewAll, { count: total })}
          </Link>
        )}
      </header>
      {list.data === undefined ? (
        <div aria-busy className="flex flex-col gap-3">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-4 w-full max-w-120" />
        </div>
      ) : (
        <ol className="flex flex-col gap-4">
          {shown.map((row) => (
            <Entry key={rowKey(child.def, row)} child={child} plan={plan} row={row} />
          ))}
        </ol>
      )}
      {creatable ? (
        <Composer child={child} plan={plan} relation={relation} parentId={parentId} />
      ) : null}
    </section>
  );
}
