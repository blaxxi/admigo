import type { CSSProperties } from "react";

export type Columns = number | string;

export interface ColumnLayout {
  readonly across: number;
  readonly style: CSSProperties;
}

export const COLUMN_GRID = "grid min-w-0 grid-cols-1 min-[1100px]:grid-cols-(--columns)";

export function columnLayout(columns: Columns | undefined, count: number): ColumnLayout {
  if (typeof columns === "string")
    return {
      across: columns.trim().split(/\s+/).length,
      style: { "--columns": columns } as CSSProperties,
    };
  const across = Math.max(1, Math.min(count, columns ?? count));
  return {
    across: Math.max(1, columns ?? count),
    style: { "--columns": `repeat(${String(across)}, minmax(0, 1fr))` } as CSSProperties,
  };
}
