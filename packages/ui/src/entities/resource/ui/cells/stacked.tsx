import type { ReactElement, ReactNode } from "react";
import { useClipped } from "@/shared/lib";

export function Stacked({
  children,
  subline,
  slot = "cell-secondary",
}: {
  readonly children: ReactNode;
  readonly subline: ReactNode;
  readonly slot?: string;
}): ReactElement {
  const [ref, clipped] = useClipped<HTMLSpanElement>();
  return (
    <span data-slot={slot} data-layout="below" className="flex min-w-0 flex-col">
      <span ref={ref} data-slot="cell-main" className="min-w-0 truncate">
        {children}
      </span>
      {clipped ? null : subline}
    </span>
  );
}
