import type { ReactElement, ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";

const HINT_DELAY_MS = 120;
const RAIL_SIDE_OFFSET = 8;

export const BESIDE = {
  side: "inline-end",
  collisionAvoidance: { side: "none", fallbackAxisSide: "none" },
  className: "max-w-[min(var(--container-xs),var(--available-width))]",
} as const;

export function RailTip({
  rail,
  label,
  children,
}: {
  readonly rail: boolean;
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  if (!rail) return <>{children}</>;
  return (
    <Tooltip>
      <TooltipTrigger delay={HINT_DELAY_MS} render={<span className="flex" />}>
        {children}
      </TooltipTrigger>
      <TooltipContent {...BESIDE} sideOffset={RAIL_SIDE_OFFSET}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
