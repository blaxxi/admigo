import { line } from "d3-shape";
import type { ReactElement } from "react";
import { useChartStable } from "@/shared/ui/bklit/charts/chart-context";
import { numberOf } from "./plot";

const DASH = "4 3";

export function CompareLine({
  dataKey,
  color,
}: {
  readonly dataKey: string;
  readonly color: string;
}): ReactElement | null {
  const { data, barScale, bandWidth, barXAccessor, yScale } = useChartStable();
  if (barScale === undefined || barXAccessor === undefined) return null;
  const half = (bandWidth ?? barScale.bandwidth()) / 2;
  const points = data.flatMap((row): [number, number][] => {
    const raw = row[dataKey];
    const start = barScale(barXAccessor(row));
    return raw === undefined || raw === null || start === undefined
      ? []
      : [[start + half, yScale(numberOf(raw))]];
  });
  const path = line()(points);
  if (path === null || points.length < 2) return null;
  return (
    <path
      aria-hidden
      data-slot="chart-compare-line"
      d={path}
      fill="none"
      stroke={color}
      strokeWidth={1.5}
      strokeDasharray={DASH}
      pointerEvents="none"
    />
  );
}
