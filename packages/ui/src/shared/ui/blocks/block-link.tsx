import { Link } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import { safeHref } from "@/shared/lib";

const EXTERNAL = /^([a-z][a-z\d+.-]*:|\/\/)/i;

export function BlockLink({
  href,
  className,
  children,
}: {
  readonly href: string;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  if (EXTERNAL.test(href)) {
    const safe = safeHref(href);
    if (safe === undefined) return <span className={className}>{children}</span>;
    return (
      <a href={safe} className={className}>
        {children}
      </a>
    );
  }
  return (
    <Link to={href} className={className}>
      {children}
    </Link>
  );
}
