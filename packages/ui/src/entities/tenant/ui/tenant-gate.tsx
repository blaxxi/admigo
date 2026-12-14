import { Building03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Fragment, useEffect } from "react";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLabel } from "@/shared/i18n";
import { useDelayedVisibility } from "@/shared/lib";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Spinner,
} from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";
import { useTenancy, useTenantChoice } from "../model/tenant";

function Waiting(): ReactElement {
  const { t } = useTranslation();
  const visible = useDelayedVisibility(true);
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy
      className="flex min-h-app items-center justify-center bg-canvas"
    >
      {visible ? (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Spinner aria-hidden />
          {t(($) => $.tenant.loading)}
        </p>
      ) : (
        <span className="sr-only">{t(($) => $.tenant.loading)}</span>
      )}
    </div>
  );
}

function Screen({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <div className="flex min-h-app items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-100">{children}</div>
    </div>
  );
}

export function TenantGate({ children }: { readonly children: ReactNode }): ReactElement {
  const { t } = useTranslation();
  const label = useLabel();
  const tenancy = useTenancy();
  const chosen = useTenantChoice();
  const wanted = tenancy?.currentId;
  const select = tenancy?.select;
  useEffect(() => {
    if (wanted !== undefined && wanted !== chosen) select?.(wanted);
  }, [wanted, chosen, select]);
  if (tenancy === undefined) return <>{children}</>;
  if (tenancy.records === undefined) {
    return tenancy.error === null ? (
      <Waiting />
    ) : (
      <Screen>
        <ErrorState error={tenancy.error} onRetry={tenancy.retry} level={1} />
      </Screen>
    );
  }
  if (wanted === undefined) {
    return (
      <Screen>
        <Empty data-slot="no-tenants" className="rounded-lg border border-border bg-card p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HugeiconsIcon icon={Building03Icon} strokeWidth={1.5} />
            </EmptyMedia>
            <EmptyTitle role="heading" aria-level={1}>
              {t(($) => $.tenant.none, {
                resource: label.resourceInline(tenancy.resource.def),
              })}
            </EmptyTitle>
            <EmptyDescription>{t(($) => $.tenant.noneHint)}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Screen>
    );
  }
  if (wanted !== chosen) return <Waiting />;
  return <Fragment key={wanted}>{children}</Fragment>;
}
