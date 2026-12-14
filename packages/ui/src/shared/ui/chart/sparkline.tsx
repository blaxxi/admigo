import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { useValueFormat } from "@/shared/ui/blocks/value-format";
import type { MoneyScale, ValueFormat } from "@/shared/ui/blocks/value-format";
import { AreaSparkline, BarSparkline, LineSparkline } from "@/shared/ui/bklit";
import { sparklineIndexAtX } from "@/shared/ui/bklit/charts/sparkline-geometry";
import { Skeleton } from "@/shared/ui/shadcn";
import { chartDates, readDate } from "./axis";
import type { ChartBucket } from "./axis";
import { numberOf } from "./plot";

export type SparklineKind = "line" | "area" | "bar";

export interface SparklineOptions {
  readonly kind?: SparklineKind;
  readonly label?: string;
  readonly format?: ValueFormat;
  readonly currency?: string;
  readonly scale?: MoneyScale;
  readonly exponent?: number;
  readonly bucket?: ChartBucket;
  readonly height?: number;
  readonly highlight?: "last";
  readonly className?: string;
}

export interface SparklineData {
  readonly data: readonly number[] | readonly object[] | undefined;
  readonly x?: string;
  readonly y?: string;
}

export type SparklineCanvasProps = SparklineOptions & SparklineData;

const HEIGHT = 32;
const PAD = 2;
const PADDING = { top: PAD, right: PAD, bottom: PAD, left: PAD };
const DEFAULT_Y = "value";

interface Point {
  readonly value: number;
  readonly date: Date | undefined;
  readonly name: string;
}

function pointsOf(
  data: SparklineData["data"],
  x: string | undefined,
  y: string,
  timeZone: string,
): readonly Point[] {
  return (data ?? []).map((item, index) => {
    if (typeof item === "number") return { value: item, date: undefined, name: String(index + 1) };
    const row = Object.fromEntries(Object.entries(item));
    const at: unknown = x === undefined ? undefined : row[x];
    return { value: numberOf(row[y]), date: readDate(at, timeZone), name: String(at ?? index + 1) };
  });
}

export function SparklineCanvas({
  kind = "area",
  label,
  format,
  currency,
  scale,
  exponent,
  bucket,
  height = HEIGHT,
  highlight,
  className,
  data,
  x,
  y = DEFAULT_Y,
}: SparklineCanvasProps): ReactElement {
  const { t } = useTranslation();
  const formats = useFormat();
  const reduced = useReducedMotion() ?? false;
  const [hover, setHover] = useState<number | null>(null);
  const points = useMemo(
    () => pointsOf(data, x, y, formats.timeZone),
    [data, x, y, formats.timeZone],
  );
  const rows = useMemo(() => points.map((point) => ({ value: point.value })), [points]);
  const dated = points.flatMap((point) => (point.date === undefined ? [] : [point.date]));
  const dates =
    dated.length === points.length && dated.length > 0
      ? chartDates(dated, formats.dateFormat, bucket, formats.timeZone)
      : undefined;
  const value = useValueFormat(format, currency, scale, exponent);
  const name = (point: Point) => {
    if (point.date === undefined || dates === undefined) return point.name;
    const full = dates.full(point.date);
    return dates.week ? t(($) => $.chart.week, { date: full }) : full;
  };
  const style = { height } as const;
  if (data === undefined) {
    return (
      <span aria-busy className={cn("block w-full", className)} style={style}>
        <span className="sr-only">{t(($) => $.states.loading.announcement)}</span>
        <Skeleton className="size-full" />
      </span>
    );
  }
  const last = points.at(-1);
  const summary = t(($) => $.chart.trend, {
    count: points.length,
    last: value(last?.value ?? 0),
    max: value(Math.max(0, ...points.map((point) => point.value))),
  });
  const described = label === undefined ? summary : `${label}: ${summary}`;
  const shown = hover === null ? undefined : points[hover];
  const resting = highlight === "last" && points.length > 0 ? points.length - 1 : null;
  const shared = {
    data: rows,
    dataKey: "value" as const,
    height,
    padding: PADDING,
    color: "var(--chart-1)",
    "aria-label": described,
    interactive: false,
    hoverIndex: hover ?? resting,
    crosshair: hover === null ? (false as const) : ("dashed" as const),
    dot: hover !== null,
    ...(reduced ? { animate: false } : {}),
  };
  const offset =
    hover === null || points.length === 0
      ? 0
      : kind === "bar"
        ? (hover + 0.5) / points.length
        : points.length === 1
          ? 0.5
          : hover / (points.length - 1);
  return (
    <span
      data-slot="sparkline"
      className={cn("relative block w-full min-w-0", className)}
      onPointerLeave={() => setHover(null)}
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        setHover(
          sparklineIndexAtX(event.clientX - box.left, {
            count: points.length,
            width: box.width,
            padding: PADDING,
            kind: kind === "bar" ? "band" : "point",
          }),
        );
      }}
    >
      {kind === "bar" ? (
        <BarSparkline {...shared} />
      ) : kind === "line" ? (
        <LineSparkline {...shared} />
      ) : (
        <AreaSparkline {...shared} />
      )}
      {shown === undefined ? null : (
        <span
          data-slot="sparkline-tooltip"
          aria-hidden
          className="pointer-events-none absolute bottom-full z-10 mb-1 -translate-x-1/2 rounded-md bg-popover px-1.5 py-0.5 text-2xs whitespace-nowrap text-text-secondary shadow-pop"
          style={{ insetInlineStart: `${String(offset * 100)}%` }}
        >
          {name(shown)}{" "}
          <span className="font-medium text-text-strong tabular-nums">{value(shown.value)}</span>
        </span>
      )}
    </span>
  );
}
