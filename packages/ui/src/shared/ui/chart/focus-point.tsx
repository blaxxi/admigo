import { useEffect, useRef } from "react";
import { useChartHover, useChartStable } from "@/shared/ui/bklit/charts/chart-context";
import type { ChartStableContextValue, TooltipData } from "@/shared/ui/bklit/charts/chart-context";

const GROUP_GAP = 4;

function barPoint(chart: ChartStableContextValue, index: number): TooltipData | null {
  const { data, lines, yScale, barScale, bandWidth = 0, barXAccessor, stacked } = chart;
  const point = data[index];
  if (point === undefined || barScale === undefined || barXAccessor === undefined) return null;
  const start = barScale(barXAccessor(point)) ?? 0;
  const yPositions: Record<string, number> = {};
  const xPositions: Record<string, number> = {};
  const gap = lines.length > 1 ? GROUP_GAP : 0;
  const width = lines.length > 0 ? (bandWidth - gap * (lines.length - 1)) / lines.length : 0;
  let total = 0;
  lines.forEach((line, order) => {
    const value = point[line.dataKey];
    if (typeof value !== "number") return;
    total += value;
    yPositions[line.dataKey] = yScale(stacked === true ? total : value) ?? 0;
    if (stacked !== true) xPositions[line.dataKey] = start + order * (width + gap) + width / 2;
  });
  return {
    point,
    index,
    x: start + bandWidth / 2,
    yPositions,
    ...(stacked === true ? {} : { xPositions }),
  };
}

function timePoint(chart: ChartStableContextValue, index: number): TooltipData | null {
  const { data, lines, yScale, xScale, xAccessor } = chart;
  const point = data[index];
  if (point === undefined) return null;
  const yPositions: Record<string, number> = {};
  for (const line of lines) {
    const value = point[line.dataKey];
    if (typeof value === "number") yPositions[line.dataKey] = yScale(value) ?? 0;
  }
  return { point, index, x: xScale(xAccessor(point)) ?? 0, yPositions };
}

export function FocusPoint({ index }: { readonly index: number | null }): null {
  const chart = useChartStable();
  const { setTooltipData } = useChartHover();
  const owned = useRef(false);
  useEffect(() => {
    if (index === null) {
      if (owned.current) setTooltipData(null);
      owned.current = false;
      return;
    }
    const tip = chart.barScale === undefined ? timePoint(chart, index) : barPoint(chart, index);
    owned.current = tip !== null;
    setTooltipData(tip);
  }, [chart, index, setTooltipData]);
  return null;
}
