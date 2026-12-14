import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { AnimatePresence, m } from "motion/react";
import type { ReactElement } from "react";
import { useCopyToClipboard } from "@/shared/lib/hooks/use-copy-to-clipboard";
import { Button } from "@/shared/ui/shadcn/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn/tooltip";

export interface CopyButtonProps {
  readonly value: string;
  readonly label: string;
  readonly copiedLabel: string;
  readonly className?: string;
  readonly tabbable?: boolean;
}

const COPIED_MS = 1200;
const SWAP = {
  initial: { opacity: 0, scale: 0.25, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
  exit: { opacity: 0, scale: 0.25, filter: "blur(4px)" },
  transition: { type: "spring", duration: 0.3, bounce: 0 },
} as const;

export function CopyButton({
  value,
  label,
  copiedLabel,
  className,
  tabbable = true,
}: CopyButtonProps): ReactElement {
  const { isCopied, copyToClipboard } = useCopyToClipboard({ timeout: COPIED_MS });
  return (
    <Tooltip open={isCopied}>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={isCopied ? copiedLabel : label}
            tabIndex={tabbable ? undefined : -1}
            className={cn(
              "transition duration-fast text-foreground-faint hover:text-foreground",
              className,
            )}
            onClick={(event) => {
              event.stopPropagation();
              copyToClipboard(value);
            }}
          />
        }
      >
        <AnimatePresence initial={false} mode="popLayout">
          <m.span key={isCopied ? "copied" : "copy"} className="inline-flex" {...SWAP}>
            <HugeiconsIcon icon={isCopied ? Tick02Icon : Copy01Icon} strokeWidth={2} />
          </m.span>
        </AnimatePresence>
      </TooltipTrigger>
      <TooltipContent>{copiedLabel}</TooltipContent>
    </Tooltip>
  );
}
