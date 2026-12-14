import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, buttonVariants } from "@/shared/ui/shadcn";

const EDGE_START = "inline-start";
const EDGE_END = "inline-end";

export interface PageTurnerProps {
  readonly label?: ReactNode;
  readonly back: boolean;
  readonly next: boolean;
  readonly onTurn: (step: -1 | 1) => void;
  readonly previousLabel?: string;
  readonly nextLabel?: string;
  readonly slot?: string;
  readonly className?: string;
  readonly hrefs?: { readonly previous?: string; readonly next?: string };
}

export function PageTurner({
  label,
  back,
  next,
  onTurn,
  previousLabel,
  nextLabel,
  slot = "page-turner",
  className,
  hrefs,
}: PageTurnerProps): ReactElement {
  const { t } = useTranslation();
  const worded = previousLabel !== undefined || nextLabel !== undefined;
  const caption =
    label === undefined ? null : (
      <span className={cn("text-xs text-text-secondary tabular-nums", worded ? "px-1" : "me-1")}>
        {label}
      </span>
    );
  const turn = (
    step: -1 | 1,
    on: boolean,
    href: string | undefined,
    text: string | undefined,
    aria: string,
    children: ReactNode,
  ) => {
    const size = text === undefined ? "icon-sm" : "sm";
    const label = text === undefined ? aria : undefined;
    if (href === undefined || !on)
      return (
        <Button
          variant="ghost"
          size={size}
          aria-label={label}
          disabled={!on}
          onClick={() => onTurn(step)}
        >
          {children}
        </Button>
      );
    return (
      <a
        href={href}
        aria-label={label}
        data-slot="button"
        className={buttonVariants({ variant: "ghost", size })}
        onClick={(event: MouseEvent) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          onTurn(step);
        }}
      >
        {children}
      </a>
    );
  };
  const arrow = (icon: typeof ArrowLeft01Icon, worded: boolean, edge: string) =>
    worded ? (
      <HugeiconsIcon
        icon={icon}
        strokeWidth={1.5}
        className="rtl:rotate-180"
        data-icon={edge}
        aria-hidden
      />
    ) : (
      <HugeiconsIcon icon={icon} strokeWidth={1.5} className="rtl:rotate-180" />
    );
  const previous = turn(
    -1,
    back,
    hrefs?.previous,
    previousLabel,
    t(($) => $.list.previousPage),
    <>
      {arrow(ArrowLeft01Icon, previousLabel !== undefined, EDGE_START)}
      {previousLabel}
    </>,
  );
  const following = turn(
    1,
    next,
    hrefs?.next,
    nextLabel,
    t(($) => $.list.nextPage),
    <>
      {nextLabel}
      {arrow(ArrowRight01Icon, nextLabel !== undefined, EDGE_END)}
    </>,
  );
  return (
    <div
      data-slot={slot}
      className={cn(
        "flex items-center gap-1",
        worded ? "justify-between" : "justify-end",
        className,
      )}
    >
      {worded ? previous : caption}
      {worded ? caption : previous}
      {following}
    </div>
  );
}
