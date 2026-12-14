import NumberFlow from "@number-flow/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useFormat } from "@/shared/i18n";
import { flowGroups } from "./flow-number";

export interface CountBadgeProps {
  readonly value: number;
  readonly active?: boolean;
  readonly attention?: boolean;
  readonly slot?: string;
  readonly className?: string;
  readonly prefix?: string;
  readonly max?: number;
}

export function CountBadge({
  value,
  active = false,
  attention = false,
  slot = "count-badge",
  className,
  prefix,
  max,
}: CountBadgeProps): ReactElement {
  const format = useFormat();
  const over = max !== undefined && value > max;
  const shown = over ? max : value;
  const exact = format.number(value);
  const short = format.count(value);
  const compact = !over && short !== exact;
  return (
    <span
      data-slot={slot}
      data-attention={attention ? "true" : undefined}
      title={compact ? exact : undefined}
      className={cn(
        "inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-sm px-1 text-2xs/[18px] font-semibold text-text-secondary tabular-nums transition-[background-color,color] duration-fast",
        attention
          ? "bg-warning/15 text-warning-foreground dark:bg-warning/20 dark:text-warning"
          : active
            ? "bg-border"
            : "bg-fill",
        flowGroups(format.numberFormat()),
        className,
      )}
    >
      <span className="sr-only">
        {prefix}
        {exact}
      </span>
      {compact ? (
        <span aria-hidden="true">
          {prefix}
          {short}
        </span>
      ) : over ? (
        <span aria-hidden>
          {prefix}
          {format.number(shown)}+
        </span>
      ) : (
        <NumberFlow
          aria-hidden
          value={value}
          prefix={prefix}
          locales={format.locale}
          format={{ useGrouping: true }}
          willChange={false}
        />
      )}
    </span>
  );
}

export function CountText({
  value,
  slot,
  className,
}: {
  readonly value: number;
  readonly slot?: string;
  readonly className?: string;
}): ReactElement {
  const format = useFormat();
  const exact = format.number(value);
  const short = format.count(value);
  return (
    <span data-slot={slot} title={short === exact ? undefined : exact} className={className}>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{exact}</span>
    </span>
  );
}
