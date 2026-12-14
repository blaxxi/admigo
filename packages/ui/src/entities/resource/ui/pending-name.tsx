import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";
import { Skeleton } from "@/shared/ui/shadcn";

const NAME_WIDTH_CH = 14;

export function PendingName({ className }: { readonly className?: string }): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      aria-busy
      data-slot="pending-name"
      className={cn("inline-flex min-w-0 items-center align-middle", className)}
    >
      <Skeleton className="h-[1em] max-w-full" style={{ inlineSize: `${NAME_WIDTH_CH}ch` }} />
      <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
    </span>
  );
}
