import { LockKeyIcon, UserBlock01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/entities/session";
import type { SessionStatus } from "@/entities/session";
import { useSettings } from "@/shared/config";
import { useDelayedVisibility } from "@/shared/lib";
import { BrandedScreen } from "@/shared/ui/brand";
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Spinner,
} from "@/shared/ui/shadcn";
import { ErrorState } from "@/shared/ui/states";

export type SessionScreenStatus = Extract<
  SessionStatus,
  { readonly kind: "checking" | "ended" | "failed" }
>;

function Checking(): ReactElement {
  const { t } = useTranslation();
  const visible = useDelayedVisibility(true);
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy
      data-slot="session-checking"
      className="flex min-h-app items-center justify-center bg-canvas"
    >
      {visible ? (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Spinner aria-hidden />
          {t(($) => $.auth.checking)}
        </p>
      ) : (
        <span className="sr-only">{t(($) => $.auth.checking)}</span>
      )}
    </div>
  );
}

function Ended({ reason }: { readonly reason: "disabled" | "external" }): ReactElement {
  const { t } = useTranslation();
  const { brand } = useSettings();
  const { signOut, method } = useSession();
  const external = reason === "external";
  const copy = method.kind === "external" ? method.ended : undefined;
  return (
    <BrandedScreen>
      <Empty data-slot="access-ended" className="rounded-lg border border-border bg-card p-4">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={external ? LockKeyIcon : UserBlock01Icon} strokeWidth={1.5} />
          </EmptyMedia>
          <EmptyTitle role="heading" aria-level={1}>
            {external
              ? (copy?.title ?? t(($) => $.auth.ended.externalTitle))
              : t(($) => $.auth.ended.title)}
          </EmptyTitle>
          <EmptyDescription>
            {external
              ? (copy?.description ?? t(($) => $.auth.ended.externalDescription))
              : t(($) => $.auth.ended.description, { app: brand.name })}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {external ? (
            <Button onClick={() => window.location.reload()}>
              {t(($) => $.auth.ended.reload)}
            </Button>
          ) : (
            <Button variant="outline" onClick={() => void signOut()}>
              {t(($) => $.auth.ended.action)}
            </Button>
          )}
        </EmptyContent>
      </Empty>
    </BrandedScreen>
  );
}

export function SessionScreen({ status }: { readonly status: SessionScreenStatus }): ReactElement {
  const { retry } = useSession();
  switch (status.kind) {
    case "checking":
      return <Checking />;
    case "ended":
      return <Ended reason={status.reason} />;
    case "failed":
      return (
        <BrandedScreen>
          <ErrorState error={status.error} onRetry={retry} level={1} />
        </BrandedScreen>
      );
  }
}
