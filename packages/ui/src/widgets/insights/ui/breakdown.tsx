import type { Query } from "@admigo/core";
import type { ReactElement, ReactNode } from "react";
import { Chrome, Quiet, splitChrome } from "./frame";
import type { WidgetChrome } from "./frame";
import { useTranslation } from "react-i18next";
import { breakdownField } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useSettings } from "@/shared/config";
import { usePeriodScope } from "../model/period";
import { fieldNamed, resourceNamed } from "../model/spec";
import { CHART_COLORS } from "@/shared/ui/chart";
import { BlockLink, useValueFormat } from "@/shared/ui/blocks";
import type { MoneyScale, ValueFormat } from "@/shared/ui/blocks";
import { Failed, Pending, ShareTile, StatusTile, TileFrame } from "./tiles";
import type { ShareItem } from "./tiles";

export interface BreakdownResourceProps extends WidgetChrome {
  readonly resource: string;
  readonly field?: string;
  readonly filters?: Query["filters"];
  readonly label?: string;
  readonly time?: string | false;
}

export interface BreakdownItem {
  readonly label: string;
  readonly value: number;
  readonly href?: string;
  readonly color?: string;
}

export interface BreakdownValueProps extends WidgetChrome {
  readonly label: string;
  readonly items: readonly BreakdownItem[] | undefined;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly hint?: string;
  readonly status?: "loading" | "error" | "ready";
  readonly onRetry?: () => void;
  readonly resource?: never;
}

export type BreakdownProps = BreakdownResourceProps | BreakdownValueProps;

function BreakdownBody({
  resource: name,
  field,
  filters = [],
  label,
  time,
}: Omit<BreakdownResourceProps, keyof WidgetChrome>): ReactElement | null {
  const { t } = useTranslation();
  const admin = useAdmin();
  const { statuses } = useSettings();
  const resource = resourceNamed(admin, name, "Breakdown");
  const target =
    field === undefined
      ? breakdownField(resource.def, {
          has: (owner, candidate) => statuses[`${owner}.${candidate}`] !== undefined,
        })
      : fieldNamed(resource, field, "Breakdown");
  if (target === undefined)
    throw new Error(`Breakdown: "${name}" has no status field; pass field.`);
  const scope = usePeriodScope(resource, time, true);
  return (
    <StatusTile
      resource={resource}
      field={target}
      period={scope.label ?? t(($) => $.dashboard.allTime)}
      {...(label === undefined ? {} : { title: label })}
      filters={filters}
      scope={scope.filters}
    />
  );
}

function ValueBreakdownBody({
  label: title,
  items,
  format,
  currency,
  scale,
  exponent,
  hint,
  status = "ready",
  onRetry,
}: Omit<BreakdownValueProps, keyof WidgetChrome>): ReactElement {
  const { t } = useTranslation();
  const text = useValueFormat(format, currency, scale, exponent);
  if (status === "error" || status === "loading" || items === undefined) {
    return (
      <TileFrame label={title}>
        {status === "error" ? (
          <Failed {...(onRetry === undefined ? {} : { retry: onRetry })} />
        ) : (
          <Pending />
        )}
      </TileFrame>
    );
  }
  if (items.every((item) => item.value === 0)) {
    return (
      <TileFrame label={title}>
        <Quiet>{t(($) => $.widgets.empty)}</Quiet>
      </TileFrame>
    );
  }
  const shares = items.map((item, index): ShareItem => {
    const href = item.href;
    const color = item.color ?? CHART_COLORS[index % CHART_COLORS.length] ?? CHART_COLORS[0];
    return {
      key: `${String(index)}:${item.label}`,
      value: item.value,
      color,
      label: (
        <span className="flex min-w-0 items-center gap-2 text-sm">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ background: color }}
          />
          <span className="truncate">{item.label}</span>
        </span>
      ),
      ...(href === undefined
        ? {}
        : {
            link: (className: string, children: ReactNode) => (
              <BlockLink href={href} className={className}>
                {children}
              </BlockLink>
            ),
          }),
    };
  });
  return (
    <ShareTile
      title={title}
      {...(hint === undefined ? {} : { meta: hint })}
      items={shares}
      format={text}
    />
  );
}

export function Breakdown(props: BreakdownProps): ReactElement {
  if (props.resource === undefined) {
    const [chrome, rest] = splitChrome(props);
    return (
      <Chrome chrome={chrome}>
        <ValueBreakdownBody {...rest} />
      </Chrome>
    );
  }
  const [chrome, rest] = splitChrome(props);
  return (
    <Chrome chrome={chrome}>
      <BreakdownBody {...rest} />
    </Chrome>
  );
}
