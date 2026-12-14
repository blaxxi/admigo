import { RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { EndpointState } from "@/shared/api";
import { useFormat } from "@/shared/i18n";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { useAutoRefresh } from "../model/use-auto-refresh";

type Row = Readonly<Record<string, unknown>>;

interface RefreshCommon {
  readonly showUpdated?: boolean;
  readonly className?: string;
}

export type RefreshButtonProps = RefreshCommon &
  (
    | {
        readonly resource: string;
        readonly rows?: readonly Row[];
        readonly endpoint?: never;
        readonly every?: never;
      }
    | {
        readonly endpoint: EndpointState<unknown> | readonly EndpointState<unknown>[];
        readonly every?: number;
        readonly resource?: never;
        readonly rows?: never;
      }
  );

interface RefreshState {
  readonly every: number | undefined;
  readonly updatedAt: Date | undefined;
  readonly refreshing: boolean;
  readonly refresh: () => void;
}

function RefreshControl({
  state,
  showUpdated = false,
  className,
}: RefreshCommon & { readonly state: RefreshState }): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const updated =
    state.updatedAt === undefined
      ? undefined
      : t(($) => $.list.updatedAt, { time: format.dateTime(state.updatedAt) });
  const hint =
    state.every === undefined
      ? (updated ?? t(($) => $.list.refresh))
      : t(($) => $.list.autoRefresh, { seconds: state.every, updated: updated ?? "" });
  const button = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t(($) => $.list.refresh)}
            aria-description={hint}
            aria-busy={state.refreshing || undefined}
            data-slot="refresh"
            data-auto={state.every === undefined ? undefined : ""}
            className={cn(!showUpdated && className)}
            onClick={state.refresh}
          />
        }
      >
        <HugeiconsIcon
          icon={RefreshIcon}
          strokeWidth={1.5}
          className={cn(state.refreshing && "motion-safe:animate-spin")}
        />
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
  if (!showUpdated) return button;
  return (
    <span data-slot="refresh-status" className={cn("inline-flex items-center gap-1", className)}>
      {updated === undefined ? null : (
        <span className="text-xs text-text-secondary tabular-nums">{updated}</span>
      )}
      {button}
    </span>
  );
}

function ResourceRefresh({
  resource,
  rows,
  ...common
}: RefreshCommon & { readonly resource: string; readonly rows?: readonly Row[] }): ReactElement {
  const auto = useAutoRefresh(resource, rows);
  return (
    <RefreshControl
      {...common}
      state={{
        every: auto.every,
        updatedAt: auto.updatedAt,
        refreshing: auto.refreshing,
        refresh: () => void auto.refresh(),
      }}
    />
  );
}

function latest(states: readonly EndpointState<unknown>[]): Date | undefined {
  const times = states.flatMap((state) => (state.updatedAt === undefined ? [] : [state.updatedAt]));
  return times.length === 0 ? undefined : new Date(Math.min(...times));
}

export function RefreshButton(props: RefreshButtonProps): ReactElement {
  const { showUpdated, className } = props;
  const common = {
    ...(showUpdated === undefined ? {} : { showUpdated }),
    ...(className === undefined ? {} : { className }),
  };
  if (props.endpoint === undefined) {
    return (
      <ResourceRefresh
        resource={props.resource}
        {...(props.rows === undefined ? {} : { rows: props.rows })}
        {...common}
      />
    );
  }
  const states: readonly EndpointState<unknown>[] = Array.isArray(props.endpoint)
    ? props.endpoint
    : [props.endpoint];
  return (
    <RefreshControl
      {...common}
      state={{
        every: props.every,
        updatedAt: latest(states),
        refreshing: states.some((state) => state.fetching),
        refresh: () => {
          for (const state of states) state.refetch();
        },
      }}
    />
  );
}
