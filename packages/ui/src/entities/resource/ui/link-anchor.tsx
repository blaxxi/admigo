import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import type { LinkTarget } from "../model/link-target";
import { safeHref } from "@/shared/lib";

export interface LinkAnchorProps {
  readonly target: LinkTarget;
  readonly className?: string;
  readonly slot?: string;
  readonly tabIndex?: number;
  readonly variant?: string;
  readonly children: ReactNode;
}

function stop(event: MouseEvent): void {
  event.stopPropagation();
}

export function LinkAnchor({
  target,
  className,
  slot = "link",
  tabIndex,
  variant,
  children,
}: LinkAnchorProps): ReactElement {
  if (target.kind === "route")
    return (
      <Link
        to={target.to}
        params={target.params}
        search={target.search}
        data-slot={slot}
        data-variant={variant}
        className={className}
        tabIndex={tabIndex}
        onClick={stop}
      >
        {children}
      </Link>
    );
  const opened = target.web || /^(mailto|tel):/u.test(target.href);
  const safe = safeHref(target.href);
  return (
    <a
      {...(safe === undefined ? {} : { href: safe })}
      target={opened ? "_blank" : undefined}
      rel={opened ? "noopener noreferrer" : undefined}
      data-slot={slot}
      data-variant={variant}
      className={className}
      tabIndex={tabIndex}
      onClick={stop}
    >
      {children}
      {target.web ? (
        <HugeiconsIcon
          icon={ArrowUpRight01Icon}
          strokeWidth={1.5}
          aria-hidden
          className="size-3.5 shrink-0 text-icon"
        />
      ) : null}
    </a>
  );
}
