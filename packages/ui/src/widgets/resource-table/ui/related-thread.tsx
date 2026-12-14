import type { AdminResource, Query, ResourceDef } from "@admigo/core";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { relatedQuery, ResourceEmpty, ThreadMessages } from "@/entities/resource";
import type { ThreadPlan } from "@/entities/resource";
import type { ThreadSettings } from "@/shared/config";
import { CountBadge } from "@/shared/ui/data";
import { Button, Skeleton } from "@/shared/ui/shadcn";

type RelationDef = NonNullable<ResourceDef["relations"]>[number];
type Row = Readonly<Record<string, unknown>>;

export interface RelatedThreadProps {
  readonly parent: AdminResource;
  readonly parentId: string;
  readonly relation: RelationDef;
  readonly child: AdminResource;
  readonly plan: ThreadPlan;
  readonly settings: ThreadSettings;
  readonly limit: number;
  readonly title: string;
}

const NO_ROWS: readonly Row[] = [];
const FIRST_PAGE = 1;
const THREAD_PAGE = 20;

function pageQuery(page: number, perPage: number): Query {
  return { filters: [], sort: [], page: { kind: "offset", page, perPage } };
}

function moment(row: Row | undefined, plan: ThreadPlan): number | undefined {
  const key = plan.order ?? plan.time;
  const value = key === undefined ? undefined : row?.[key.name];
  if (typeof value === "number") return value;
  const parsed = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? undefined : parsed;
}

function newestFirst(plan: ThreadPlan, rows: readonly Row[]): boolean {
  const first = moment(rows[0], plan);
  const last = moment(rows.at(-1), plan);
  return first !== undefined && last !== undefined && first > last;
}

function pageNumbers(from: number, count: number): readonly number[] {
  return Array.from({ length: count }, (_, index) => from + index);
}

export function RelatedThread({
  parent,
  parentId,
  relation,
  child,
  plan,
  settings,
  limit,
  title,
}: RelatedThreadProps): ReactElement | null {
  const { t } = useTranslation();
  const heading = useId();
  const note = useId();
  const [earlier, setEarlier] = useState(0);
  const perPage = settings.pageSize ?? Math.max(limit, THREAD_PAGE);
  const first = useQuery(
    relatedQuery(parent, parentId, relation.name, pageQuery(FIRST_PAGE, perPage)),
  );
  const total = first.data?.total;
  const pages = total === undefined ? FIRST_PAGE : Math.max(FIRST_PAGE, Math.ceil(total / perPage));
  const reversed = newestFirst(plan, first.data?.items ?? NO_ROWS);
  const shortTail = !reversed && total !== undefined && pages > FIRST_PAGE && total % perPage !== 0;
  const span = Math.min(pages, FIRST_PAGE + (shortTail ? 1 : 0) + earlier);
  const numbers = reversed ? pageNumbers(FIRST_PAGE, span) : pageNumbers(pages - span + 1, span);
  const loaded = useQueries({
    queries: numbers.map((page) => ({
      ...relatedQuery(parent, parentId, relation.name, pageQuery(page, perPage)),
      enabled: first.data !== undefined,
    })),
  });
  const rows = loaded.flatMap((result) => result.data?.items ?? NO_ROWS);
  const busy = loaded.some((result) => result.isFetching);
  const waiting = first.data === undefined || (rows.length === 0 && busy);
  if (first.data !== undefined && total === 0 && relation.showEmpty !== true) return null;
  return (
    <section
      data-slot="related-thread"
      aria-labelledby={heading}
      {...(settings.description === undefined ? {} : { "aria-describedby": note })}
      className="flex min-w-0 flex-col gap-3"
    >
      <header className="flex min-w-0 flex-col gap-0.5">
        <div className="flex h-7 items-center gap-2">
          <h2 id={heading} className="text-base font-semibold text-text-strong">
            {title}
          </h2>
          {total === undefined ? null : <CountBadge value={total} />}
        </div>
        {settings.description === undefined ? null : (
          <p id={note} className="text-sm text-text-secondary">
            {settings.description}
          </p>
        )}
      </header>
      {span < pages ? (
        <div data-slot="thread-earlier" className="flex justify-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => setEarlier((current) => current + 1)}
          >
            {t(($) => $.feed.earlier)}
          </Button>
        </div>
      ) : null}
      {waiting ? (
        <div aria-busy className="flex flex-col gap-3">
          <Skeleton className="h-12 w-2/3 self-end rounded-lg" />
          <Skeleton className="h-16 w-5/6 rounded-lg" />
        </div>
      ) : rows.length === 0 ? (
        <ResourceEmpty def={child.def} className="rounded-lg border border-border-subtle" />
      ) : (
        <ThreadMessages def={child.def} plan={plan} rows={rows} settings={settings} />
      )}
    </section>
  );
}
