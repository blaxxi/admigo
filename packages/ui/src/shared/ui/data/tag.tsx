import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import type { StatusHue } from "@/shared/config";
import { safeHref } from "@/shared/lib";

export interface TagProps {
  readonly label: string;
  readonly hue: StatusHue;
  readonly color?: string;
  readonly className?: string;
  readonly action?: ReactNode;
  readonly mark?: ReactNode;
}

export const QUIET_CHIP =
  "inline-flex h-(--chip-h) max-w-full min-w-0 items-center gap-1.5 rounded-sm bg-fill-subtle px-1.5 text-xs font-medium text-text transition-colors duration-instant";

export function HueDot({
  hue,
  color,
}: {
  readonly hue: StatusHue;
  readonly color?: string | undefined;
}): ReactElement {
  return (
    <span
      aria-hidden
      data-hue={hue}
      data-slot="hue-dot"
      className="size-1.5 shrink-0 rounded-[50%] bg-hue-dot"
      style={color === undefined ? undefined : { background: color }}
    />
  );
}

export function Tag({ label, hue, color, className, action, mark }: TagProps): ReactElement {
  return (
    <span
      data-slot="tag"
      className={cn(QUIET_CHIP, "shrink-0", action === undefined ? undefined : "pe-0.5", className)}
    >
      {mark ?? <HueDot hue={hue} color={color} />}
      <span className="truncate">{label}</span>
      {action}
    </span>
  );
}

export function TagImage({ src }: { readonly src: string }): ReactElement | null {
  const safe = safeHref(src, { download: true });
  if (safe === undefined) return null;
  return (
    <img
      src={safe}
      alt=""
      data-slot="tag-image"
      className="-ms-0.5 size-4 shrink-0 rounded-xs object-cover"
    />
  );
}
