import { fillTemplate } from "@admigo/core";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { EndpointState } from "@/shared/api";
import { useFormat } from "@/shared/i18n";
import { Button, Callout } from "@/shared/ui/blocks";

export interface RefreshNoticeProps {
  readonly endpoint: EndpointState<unknown> | readonly EndpointState<unknown>[];
  readonly message?: string;
  readonly className?: string;
}

export function RefreshNotice({
  endpoint,
  message,
  className,
}: RefreshNoticeProps): ReactElement | null {
  const { t } = useTranslation();
  const format = useFormat();
  const states: readonly EndpointState<unknown>[] = Array.isArray(endpoint) ? endpoint : [endpoint];
  const failed = states.filter((state) => state.status === "error" && state.data !== undefined);
  if (failed.length === 0) return null;
  const times = failed.flatMap((state) => (state.updatedAt === undefined ? [] : [state.updatedAt]));
  const time = times.length === 0 ? "" : format.dateTime(new Date(Math.min(...times)));
  const title =
    message === undefined
      ? t(($) => $.list.refreshFailedAt, { time })
      : (fillTemplate(message, { time }) ?? message);
  return (
    <div data-slot="refresh-notice" className={className}>
      <Callout
        tone="warning"
        title={title}
        action={
          <Button
            variant="secondary"
            size="sm"
            pending={failed.some((state) => state.fetching)}
            onClick={() => {
              for (const state of failed) state.refetch();
            }}
          >
            {t(($) => $.states.server.action)}
          </Button>
        }
      />
    </div>
  );
}
