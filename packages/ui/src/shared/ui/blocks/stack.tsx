import { cn } from "cn";
import { Children } from "react";
import type { ReactElement, ReactNode } from "react";
import { COLUMN_GRID, columnLayout } from "./columns";
import type { Columns } from "./columns";

const GAPS = { none: "gap-0", xs: "gap-1", sm: "gap-2", md: "gap-3", lg: "gap-4" } as const;
const ALIGN = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  baseline: "items-baseline",
  stretch: "items-stretch",
} as const;
const JUSTIFY = { start: "justify-start", between: "justify-between", end: "justify-end" } as const;

export interface StackProps {
  readonly children: ReactNode;
  readonly direction?: "column" | "row";
  readonly columns?: Columns;
  readonly gap?: keyof typeof GAPS;
  readonly align?: keyof typeof ALIGN;
  readonly justify?: keyof typeof JUSTIFY;
  readonly wrap?: boolean;
  readonly as?: "div" | "section" | "ul" | "ol";
  readonly label?: string;
  readonly className?: string;
}

export function Stack({
  children,
  direction = "column",
  columns,
  gap = "md",
  align,
  justify,
  wrap = false,
  as: Element = "div",
  label,
  className,
}: StackProps): ReactElement {
  const grid =
    columns === undefined ? undefined : columnLayout(columns, Children.toArray(children).length);
  return (
    <Element
      data-slot="stack"
      data-direction={grid === undefined ? direction : "columns"}
      role={label === undefined || Element !== "div" ? undefined : "group"}
      aria-label={label}
      style={grid?.style}
      className={cn(
        grid !== undefined ? COLUMN_GRID : "flex min-w-0",
        grid === undefined && (direction === "row" ? "flex-row" : "flex-col"),
        GAPS[gap],
        align === undefined ? undefined : ALIGN[align],
        justify === undefined ? undefined : JUSTIFY[justify],
        wrap && grid === undefined && "flex-wrap",
        className,
      )}
    >
      {children}
    </Element>
  );
}
