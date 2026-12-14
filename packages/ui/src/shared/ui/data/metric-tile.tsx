import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FlowNumber } from "./flow-number";
import type { NumberShape } from "./flow-number";
import { Button, Skeleton, Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";

export function TileLabel({
  text,
  scope,
}: {
  readonly text: string;
  readonly scope?: "all" | "page";
}) {
  const { t } = useTranslation();
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs/4 font-medium text-text-secondary">
      <span className="text-pretty">{text}</span>
      {scope === "page" ? (
        <Tooltip>
          <TooltipTrigger
            render={<span data-scope="page" />}
            className="shrink-0 rounded-sm bg-fill px-1 text-2xs/[16px] text-text-secondary"
          >
            {t(($) => $.metrics.thisPage)}
          </TooltipTrigger>
          <TooltipContent>{t(($) => $.metrics.thisPageHint)}</TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  );
}

export function TileMeta({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <span className={cn("text-xs/4 text-pretty text-text-secondary tabular-nums", className)}>
      {children}
    </span>
  );
}

export function TileValue({
  value,
  className,
  ...shape
}: NumberShape & {
  readonly value: number;
  readonly className?: string;
}) {
  return (
    <FlowNumber
      value={value}
      {...shape}
      className={cn("block text-xl font-semibold text-text-strong trim-cap", className)}
    />
  );
}

export function TilePending(): ReactElement {
  const { t } = useTranslation();
  return (
    <span aria-busy className="flex flex-col gap-2">
      <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
      <Skeleton className="h-5 w-20" />
      <Skeleton className="h-3 w-28" />
    </span>
  );
}

export function TileFailed({ retry }: { readonly retry: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <span role="alert" className="flex items-center gap-2">
      <TileMeta>{t(($) => $.metrics.failed)}</TileMeta>
      <Button variant="ghost" size="sm" onClick={retry}>
        {t(($) => $.metrics.retry)}
      </Button>
    </span>
  );
}
