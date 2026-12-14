import {
  Alert02Icon,
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/shared/ui/reui";

const TONES = {
  info: { variant: "info", icon: InformationCircleIcon },
  positive: { variant: "success", icon: CheckmarkCircle02Icon },
  warning: { variant: "warning", icon: Alert02Icon },
  danger: { variant: "destructive", icon: AlertCircleIcon },
} as const;

export type CalloutTone = keyof typeof TONES;

export interface CalloutProps {
  readonly title: ReactNode;
  readonly tone?: CalloutTone;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
  readonly icon?: ReactNode;
  readonly className?: string;
}

export function Callout({
  title,
  tone = "info",
  children,
  action,
  icon,
  className,
}: CalloutProps): ReactElement {
  const style = TONES[tone];
  return (
    <Alert
      role={tone === "danger" ? "alert" : "status"}
      data-slot="callout"
      data-tone={tone}
      variant={style.variant}
      className={cn(
        "gap-y-2 py-3",
        children !== undefined && "items-start [&>svg]:translate-y-0.5",
        className,
      )}
    >
      {icon ?? <HugeiconsIcon icon={style.icon} strokeWidth={1.5} aria-hidden />}
      <div data-slot="callout-body" className="col-start-2 grid min-w-0 gap-0.5">
        <AlertTitle>{title}</AlertTitle>
        {children === undefined ? null : <AlertDescription>{children}</AlertDescription>}
      </div>
      {action === undefined ? null : <AlertAction className="max-sm:mt-0">{action}</AlertAction>}
    </Alert>
  );
}
