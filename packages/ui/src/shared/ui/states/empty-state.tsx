import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";

export type EmptyStateTone = "neutral" | "success" | "warning";

export type EmptyStateVariant = "plain" | "card";

export interface EmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly icon?: ReactNode;
  readonly tone?: EmptyStateTone;
  readonly action?: ReactNode;
  readonly variant?: EmptyStateVariant;
  readonly className?: string;
}

const TONES: Readonly<Record<EmptyStateTone, string>> = {
  neutral: "bg-fill text-icon",
  success: "bg-success/10 text-success-foreground dark:text-success",
  warning: "bg-warning/10 text-warning-foreground dark:text-warning",
};

export function EmptyState({
  title,
  description,
  icon,
  tone = "neutral",
  action,
  variant = "plain",
  className,
}: EmptyStateProps): ReactElement {
  const card = variant === "card";
  return (
    <div
      data-slot="empty-state"
      data-variant={variant}
      className={cn(
        "flex w-full min-w-0 flex-col items-center justify-center gap-1 px-4 py-6 text-center",
        card && "rounded-lg border border-border bg-card py-10",
        className,
      )}
    >
      {icon === undefined || icon === null ? null : (
        <span
          aria-hidden
          data-slot="empty-state-icon"
          data-tone={tone}
          className={cn(
            "mb-1.5 flex size-8 shrink-0 items-center justify-center rounded-md [&_svg]:size-4",
            card && "mb-2 size-10 rounded-full [&_svg]:size-5",
            TONES[tone],
          )}
        >
          {icon}
        </span>
      )}
      <p
        data-slot="empty-state-title"
        className={cn(
          "max-w-sm text-sm font-semibold text-balance text-text-strong",
          card && "text-lg",
        )}
      >
        {title}
      </p>
      {description === undefined ? null : (
        <p
          data-slot="empty-state-description"
          className="max-w-sm text-sm text-pretty text-text-secondary"
        >
          {description}
        </p>
      )}
      {action === undefined || action === null ? null : (
        <div data-slot="empty-state-action" className="mt-2 flex items-center gap-2">
          {action}
        </div>
      )}
    </div>
  );
}
