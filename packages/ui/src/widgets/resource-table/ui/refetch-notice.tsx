import { Alert02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertAction, AlertTitle } from "@/shared/ui/reui";
import { Button } from "@/shared/ui/shadcn";

export function RefetchNotice({ onRetry }: { readonly onRetry: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot="refetch-notice"
      className="pointer-events-none absolute inset-x-0 bottom-2 z-40 flex justify-center px-(--gutter)"
    >
      <Alert role="status" className="pointer-events-auto w-auto max-w-xl shadow-pop">
        <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} className="text-muted-foreground" />
        <AlertTitle className="font-normal">{t(($) => $.list.refreshFailed)}</AlertTitle>
        <AlertAction>
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t(($) => $.states.server.action)}
          </Button>
        </AlertAction>
      </Alert>
    </div>
  );
}
