import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";

export function Denied({
  reason,
  children,
}: {
  readonly reason: string | undefined;
  readonly children: ReactElement;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Tooltip>
      <TooltipTrigger render={<span data-slot="denied" className="inline-flex" />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{reason ?? t(($) => $.permissions.denied)}</TooltipContent>
    </Tooltip>
  );
}
