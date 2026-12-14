import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { FIELD_SURFACE, FIELD_TEXT } from "@/shared/ui/data";

const SHELL =
  "flex w-full min-w-0 items-center gap-1.5 px-2 focus-within:focus-ring-field has-aria-invalid:border-destructive";
export const BARE = FIELD_TEXT;

export function height(compact: boolean): string {
  return compact ? "h-(--control-h)" : "h-(--field-h)";
}

export function Shell({
  compact,
  prefix,
  suffix,
  status,
  children,
}: {
  readonly compact: boolean;
  readonly prefix?: ReactNode;
  readonly suffix?: ReactNode;
  readonly status?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div data-slot="field-shell" className={cn(FIELD_SURFACE, SHELL, height(compact))}>
      {prefix === undefined ? null : (
        <span
          data-slot="field-prefix"
          className="flex shrink-0 items-center text-text-tertiary has-[>button]:-ms-0.5"
        >
          {prefix}
        </span>
      )}
      {children}
      {suffix === undefined ? null : (
        <span
          data-slot="field-suffix"
          className="flex shrink-0 items-center text-sm text-text-tertiary has-[>button]:-me-0.5"
        >
          {suffix}
        </span>
      )}
      {status === undefined ? null : (
        <span className="flex shrink-0 items-center empty:hidden">{status}</span>
      )}
    </div>
  );
}
