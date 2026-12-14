import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { MouseEventHandler, ReactElement, ReactNode } from "react";
import { pageLocation, safeHref } from "@/shared/lib";
import { Button as BaseButton, buttonVariants } from "@/shared/ui/shadcn";

const OPENER_POLICY = "noreferrer";
const EXTERNAL = /^([a-z][a-z\d+.-]*:|\/\/)/i;

const VARIANTS = {
  primary: "default",
  secondary: "outline",
  ghost: "ghost",
  danger: "destructive",
  link: "link",
} as const;

const INLINE = "h-auto gap-1 px-0 has-data-[icon=inline-start]:ps-0 align-baseline underline";

export interface ButtonProps {
  readonly children: ReactNode;
  readonly variant?: keyof typeof VARIANTS;
  readonly size?: "sm" | "md";
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly download?: string | boolean;
  readonly target?: "_blank" | "_self";
  readonly type?: "button" | "submit";
  readonly disabled?: boolean;
  readonly pending?: boolean;
  readonly onClick?: MouseEventHandler<HTMLElement>;
  readonly className?: string;
}

export function Button({
  children,
  variant = "secondary",
  size = "sm",
  icon,
  href,
  download,
  target,
  type = "button",
  disabled = false,
  pending = false,
  onClick,
  className,
}: ButtonProps): ReactElement {
  const content = (
    <>
      {icon === undefined ? null : <span data-icon="inline-start">{icon}</span>}
      {children}
    </>
  );
  const own = cn(variant === "link" && INLINE, className);
  const shared = {
    variant: VARIANTS[variant],
    size: size === "md" ? ("default" as const) : ("sm" as const),
    "data-slot": "button",
    "aria-busy": pending || undefined,
    ...(own === "" ? {} : { className: own }),
  };
  if (href !== undefined && !disabled) {
    const look = cn(buttonVariants({ variant: shared.variant, size: shared.size }), own);
    if (!EXTERNAL.test(href) && target !== "_blank" && download === undefined) {
      const place = pageLocation(href);
      return (
        <Link
          to={place.to}
          search={place.search}
          hash={place.hash === "" ? undefined : place.hash}
          data-slot="button"
          className={look}
          {...(onClick === undefined ? {} : { onClick })}
        >
          {content}
        </Link>
      );
    }
    const safe = safeHref(href, { download: download !== undefined });
    return (
      <a
        {...(safe === undefined ? {} : { href: safe })}
        data-slot="button"
        className={look}
        {...(download === undefined ? {} : { download: download === true ? "" : download })}
        {...(target === undefined
          ? {}
          : { target, ...(target === "_blank" ? { rel: OPENER_POLICY } : {}) })}
        {...(onClick === undefined ? {} : { onClick })}
      >
        {content}
      </a>
    );
  }
  return (
    <BaseButton
      {...shared}
      type={type}
      disabled={disabled || pending}
      {...(onClick === undefined ? {} : { onClick })}
    >
      {content}
    </BaseButton>
  );
}
