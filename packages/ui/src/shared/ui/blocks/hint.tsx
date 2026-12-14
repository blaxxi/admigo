import { useCallback, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";

export interface HintProps {
  readonly content: ReactNode;
  readonly children: ReactElement;
  readonly side?: "top" | "bottom" | "left" | "right";
}

const FOCUSABLE =
  'a[href], button, input, select, textarea, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

export function Hint({ content, children, side = "top" }: HintProps): ReactElement {
  const [ownStop, setOwnStop] = useState(true);
  const measure = useCallback((node: HTMLSpanElement | null) => {
    if (node !== null) setOwnStop(node.querySelector(FOCUSABLE) === null);
  }, []);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            ref={measure}
            tabIndex={ownStop ? 0 : undefined}
            data-slot="hint"
            className="inline-flex max-w-full outline-none focus-visible:focus-ring rounded-sm"
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={side} className="max-w-72 text-pretty">
        {content}
      </TooltipContent>
    </Tooltip>
  );
}
