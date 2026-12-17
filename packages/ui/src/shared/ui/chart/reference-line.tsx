import type { ReactElement } from "react";
import { useChartStable, useYScale } from "@/shared/ui/bklit/charts/chart-context";

export interface ChartReference {
  readonly value: number;
  readonly label?: string;
  readonly tone?: "neutral" | "warning" | "danger";
}

const TONES: Record<NonNullable<ChartReference["tone"]>, string> = {
  neutral: "var(--chart-line-secondary)",
  warning: "var(--warning-foreground)",
  danger: "var(--destructive-foreground)",
};
const NEUTRAL = "neutral";
const DASH = "4 3";
const LABEL_GAP = 4;
const LABEL_SIZE = 12;

export function ReferenceLines({
  lines,
}: {
  readonly lines: readonly ChartReference[];
}): ReactElement {
  const { innerWidth } = useChartStable();
  const scale = useYScale();
  return (
    <g aria-hidden>
      {lines.map((line, index) => {
        const y = scale(line.value) ?? 0;
        const color = TONES[line.tone ?? NEUTRAL];
        return (
          <g key={`${String(line.value)}:${String(index)}`} data-slot="chart-reference">
            <line
              x1={0}
              x2={innerWidth}
              y1={y}
              y2={y}
              stroke={color}
              strokeWidth={1}
              strokeDasharray={DASH}
            />
            {line.label === undefined ? null : (
              <text
                x={LABEL_GAP}
                y={y - LABEL_GAP}
                fill={color}
                fontSize={LABEL_SIZE}
                fontWeight={500}
              >
                {line.label}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
