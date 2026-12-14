import { createQuery } from "@admigo/core";
import type { AdminResource, Query } from "@admigo/core";
import { ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useQueries } from "@tanstack/react-query";
import { cn } from "cn";
import { get } from "es-toolkit/compat";
import type { ReactElement } from "react";
import { countQuery, LinkAnchor, templateFilters, useLinkTarget } from "@/entities/resource";
import type { LinkTarget } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import type { RelatedCount } from "@/shared/config";
import { useFormat } from "@/shared/i18n";
import { Skeleton } from "@/shared/ui/shadcn";

type Row = Readonly<Record<string, unknown>>;

export interface RelatedCountsProps {
  readonly record: Row;
  readonly items: readonly RelatedCount[];
  readonly className?: string;
}

interface CountRow {
  readonly item: RelatedCount;
  readonly read: { readonly target: AdminResource; readonly query: Query } | undefined;
  readonly known: number | undefined;
  readonly link: LinkTarget | undefined;
}

interface CountState {
  readonly data: number | undefined;
  readonly loading: boolean;
}

function ownCount(count: NonNullable<RelatedCount["count"]>, record: Row): number | undefined {
  const value: unknown = typeof count === "function" ? count(record) : get(record, count);
  if (Array.isArray(value)) return value.length;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function RelatedCounts({ record, items, className }: RelatedCountsProps): ReactElement {
  const admin = useAdmin();
  const format = useFormat();
  const resolve = useLinkTarget();
  const rows = items.flatMap((item): readonly CountRow[] => {
    const own = {
      ...(item.href === undefined ? {} : { href: item.href }),
      ...(item.to === undefined ? {} : { to: item.to }),
    };
    const routed = item.href !== undefined || item.to !== undefined;
    if (item.count !== undefined)
      return [
        {
          item,
          read: undefined,
          known: ownCount(item.count, record),
          link: routed ? resolve(own, record) : undefined,
        },
      ];
    const target = admin.findResource(item.resource);
    const filters = templateFilters(item.filters ?? {}, record);
    if (target === undefined || filters === undefined) return [];
    const listed = {
      to: {
        resource: item.resource,
        ...(item.filters === undefined ? {} : { filters: item.filters }),
      },
    };
    return [
      {
        item,
        read: { target, query: createQuery({ filters }) },
        known: undefined,
        link: resolve(routed ? own : listed, record),
      },
    ];
  });
  const reads = rows.flatMap((row) => (row.read === undefined ? [] : [row.read]));
  const fetched = useQueries({
    queries: reads.map(({ target, query }) => ({ ...countQuery(target, query), retry: false })),
  });
  let next = 0;
  const counts = rows.map((row): CountState => {
    if (row.read === undefined) return { data: row.known, loading: false };
    const state = fetched[next++];
    return {
      data: state?.data,
      loading: state?.isPending === true && state.fetchStatus !== "idle",
    };
  });
  return (
    <ul data-slot="related-counts" className={cn("-mx-2 flex flex-col", className)}>
      {rows.map(({ item, link }, index) => {
        const state = counts[index];
        const count = state?.data;
        const value =
          state?.loading === true ? (
            <Skeleton className="h-3 w-6" />
          ) : (
            <span
              data-slot="related-count-value"
              data-zero={count === 0 ? "" : undefined}
              className={cn(
                "text-sm tabular-nums",
                count === 0 || count === undefined
                  ? "text-text-tertiary"
                  : "font-medium text-text-strong",
              )}
            >
              {count === undefined ? "—" : format.number(count)}
            </span>
          );
        const content = (
          <>
            {item.icon === undefined ? null : (
              <span
                aria-hidden
                className="flex size-4 shrink-0 items-center text-icon [&_svg]:size-4"
              >
                {item.icon}
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-sm text-text">{item.label}</span>
            {value}
          </>
        );
        return (
          <li key={item.label} data-slot="related-count">
            {link === undefined ? (
              <span className="flex h-8 items-center gap-2 px-2">{content}</span>
            ) : (
              <LinkAnchor
                target={link}
                slot="related-count-link"
                className="group/count flex h-8 items-center gap-2 rounded-sm px-2 outline-none transition-colors duration-instant hover:bg-fill-subtle focus-visible:focus-inset"
              >
                {content}
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  strokeWidth={1.5}
                  aria-hidden
                  className="size-3.5 shrink-0 text-icon opacity-0 transition-opacity duration-instant group-hover/count:opacity-100 group-focus-visible/count:opacity-100"
                />
              </LinkAnchor>
            )}
          </li>
        );
      })}
    </ul>
  );
}
