import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ROUTE_PATHS } from "@/shared/config";
import { useDelayedVisibility } from "@/shared/lib";
import { Button, Spinner } from "@/shared/ui/shadcn";
import { ResourceEmpty } from "@/entities/resource";
import { ErrorState } from "@/shared/ui/states";
import type { ViewContext, ViewRows } from "../model/use-view";

export const VIEW_REGION = "flex min-h-0 min-w-0 flex-1 flex-col";

export interface ViewFrameProps {
  readonly view: ViewContext;
  readonly rows: ViewRows;
  readonly label: string;
  readonly slot: string;
  readonly skeleton: ReactNode;
  readonly children: ReactNode;
  readonly allowEmpty?: boolean;
}

export function ViewFrame({
  view,
  rows,
  label,
  slot,
  skeleton,
  children,
  allowEmpty = false,
}: ViewFrameProps): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const shown = useDelayedVisibility(rows.loading);
  const { def } = view;
  const body = (() => {
    if (rows.error !== null && rows.error !== undefined) {
      return (
        <div className="flex flex-1 items-center justify-center p-6">
          <ErrorState error={rows.error} onRetry={rows.retry} />
        </div>
      );
    }
    if (rows.loading) return shown ? skeleton : null;
    if (rows.rows.length === 0 && !allowEmpty) {
      if (view.empty !== undefined) return view.empty;
      return (
        <div className="flex flex-1 items-center justify-center p-6">
          <ResourceEmpty
            def={def}
            query={view.query}
            onClear={() =>
              void navigate({ to: ROUTE_PATHS.list, params: { resource: def.name }, search: {} })
            }
            {...(def.operations.create
              ? {
                  onCreate: () =>
                    void navigate({ to: ROUTE_PATHS.create, params: { resource: def.name } }),
                }
              : {})}
          />
        </div>
      );
    }
    return children;
  })();
  return (
    <section
      aria-label={label}
      aria-busy={rows.loading}
      data-slot={slot}
      className={cn(VIEW_REGION, view.className)}
    >
      {body}
      <p role="status" className="sr-only">
        {rows.loading ? t(($) => $.states.loading.announcement) : ""}
      </p>
    </section>
  );
}

export function MoreRows({ rows }: { readonly rows: ViewRows }): ReactElement | null {
  const { t } = useTranslation();
  if (!rows.more) return null;
  return (
    <div className="flex justify-center py-3">
      <Button variant="ghost" size="sm" disabled={rows.fetchingMore} onClick={rows.loadMore}>
        {rows.fetchingMore ? <Spinner /> : null}
        {t(($) => $.views.loadMore)}
      </Button>
    </div>
  );
}
