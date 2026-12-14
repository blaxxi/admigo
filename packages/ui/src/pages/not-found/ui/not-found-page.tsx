import { FileNotFoundIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ROUTE_PATHS, useSettings } from "@/shared/config";
import {
  buttonVariants,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/shared/ui/shadcn";

export function NotFoundPage(): ReactElement {
  const { t } = useTranslation();
  const action = useSettings().notFound?.action;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <HugeiconsIcon icon={FileNotFoundIcon} />
        </EmptyMedia>
        <EmptyTitle role="heading" aria-level={1}>
          {t(($) => $.states.missingPage.title)}
        </EmptyTitle>
        <EmptyDescription>{t(($) => $.states.missingPage.description)}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link
          to={action?.href ?? ROUTE_PATHS.home}
          className={buttonVariants({ variant: "outline" })}
        >
          {action?.label ?? t(($) => $.states.missingPage.action)}
        </Link>
      </EmptyContent>
    </Empty>
  );
}
