import type { ReactElement } from "react";
import { useFormat } from "@/shared/i18n";
import { useMinute } from "@/shared/lib";
import type { PeriodUnit } from "@/shared/lib";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { dateText } from "../../model/cell-text";

const DATE_TOOLTIP_DELAY_MS = 400;

export function DateCell({
  value,
  time,
  relative: leading = false,
  year = false,
  seconds = false,
  pattern,
}: {
  readonly value: string;
  readonly time: boolean;
  readonly relative?: boolean;
  readonly year?: boolean;
  readonly seconds?: boolean;
  readonly pattern?: string | undefined;
}): ReactElement {
  const format = useFormat();
  const relative = useMinute((now) => format.relative(value, new Date(now)));
  const listed = useMinute((now) =>
    dateText(value, { time, year, seconds, pattern }, format, new Date(now)),
  );
  const short = leading ? relative : listed;
  const full = time ? format.fullDateTime(value) : format.fullDate(value);
  return (
    <Tooltip>
      <TooltipTrigger
        delay={DATE_TOOLTIP_DELAY_MS}
        render={
          <time
            dateTime={value}
            data-full-value={full}
            data-relative-value={relative}
            className="block truncate text-text-secondary tabular-nums"
          />
        }
      >
        {short}
      </TooltipTrigger>
      <TooltipContent className="flex-col items-start gap-0">
        <span>{leading ? full : relative}</span>
        {leading ? null : <span className="text-background/70">{full}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

export function PeriodCell({
  value,
  unit,
}: {
  readonly value: string;
  readonly unit: PeriodUnit;
}): ReactElement {
  const format = useFormat();
  return (
    <time dateTime={value} className="block truncate text-text tabular-nums">
      {format.period(value, unit)}
    </time>
  );
}
