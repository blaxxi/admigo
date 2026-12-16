import { ticks } from "d3-array";
import { useMemo } from "react";
import type { ReactElement } from "react";
import { textWidth, themeFont, useFontsLoaded } from "@/shared/lib";
import { useChartStable, useSettledYScale } from "@/shared/ui/bklit/charts/chart-context";
import { integerTicks } from "@/shared/ui/bklit/charts/y-axis-ticks";
import { BarXAxis, Grid, YAxis } from "@/shared/ui/bklit";

const TICK_SPACING_PX = 40;
const MIN_TICKS = 2;
const MAX_TICKS = 6;
const MIN_LABELS = 3;
const LABEL_GAP_PX = 16;

export type LabelWidth = (text: string) => number;

export function useLabelWidth(): LabelWidth {
  const fonts = useFontsLoaded();
  return useMemo(() => {
    const font = `${themeFont("--admigo-text-2xs", "11px")} ${themeFont("--admigo-font-sans", "sans-serif")}`;
    return (text: string) => Math.ceil(textWidth({ text, font, tabular: true }, fonts));
  }, [fonts]);
}

export function widestTick(
  format: (value: number) => string,
  [floor, top]: readonly [number, number],
  integer: boolean | number,
  width: LabelWidth,
): number {
  const counts = Array.from({ length: MAX_TICKS - MIN_TICKS + 1 }, (_, index) => MIN_TICKS + index);
  const values = counts.flatMap((count) => integerTicks(ticks(floor, top, count), integer));
  return Math.max(0, ...values.map((value) => width(format(value))));
}

function useTickCount(integer: boolean | number): number {
  const { innerHeight } = useChartStable();
  const scale = useSettledYScale();
  const spaced = Math.min(
    MAX_TICKS,
    Math.max(MIN_TICKS, Math.round(innerHeight / TICK_SPACING_PX)),
  );
  const counts = Array.from({ length: MAX_TICKS - spaced + 1 }, (_, index) => spaced + index);
  return (
    counts.find((count) => integerTicks(scale.ticks(count), integer).length >= MIN_LABELS) ?? spaced
  );
}

export function ChartGrid({ integer }: { readonly integer: boolean | number }): ReactElement {
  const scale = useSettledYScale();
  const count = useTickCount(integer);
  return (
    <Grid
      horizontal
      numTicksRows={count}
      rowTickValues={integerTicks(scale.ticks(count), integer)}
    />
  );
}

export function ChartYAxis({
  format,
  integer,
}: {
  readonly format: (value: number) => string;
  readonly integer: boolean | number;
}): ReactElement {
  const ticks = useTickCount(integer);
  return <YAxis orientation="right" numTicks={ticks} formatValue={format} integer={integer} />;
}

export function ChartBarAxis({ labels }: { readonly labels: readonly string[] }): ReactElement {
  const { innerWidth } = useChartStable();
  const width = useLabelWidth();
  const widest = Math.max(0, ...labels.map(width)) + LABEL_GAP_PX;
  return <BarXAxis labels={labels} maxLabels={Math.max(1, Math.floor(innerWidth / widest))} />;
}
