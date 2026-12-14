import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { Denied } from "@/shared/ui/denied";
import {
  Button,
  Dialog as DialogRoot,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/shadcn";

const WIDTHS = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-3xl" } as const;

export interface DialogProps {
  readonly title: string;
  readonly description?: string;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly trigger?: ReactElement | string;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly size?: keyof typeof WIDTHS;
  readonly className?: string;
}

function Available({
  disabled,
  reason,
  children,
}: {
  readonly disabled: boolean;
  readonly reason: string | undefined;
  readonly children: ReactElement;
}): ReactElement {
  return disabled && reason !== undefined ? <Denied reason={reason}>{children}</Denied> : children;
}

export function Dialog({
  title,
  description,
  children,
  footer,
  trigger,
  disabled = false,
  disabledReason,
  open,
  onOpenChange,
  size = "md",
  className,
}: DialogProps): ReactElement {
  return (
    <DialogRoot
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined
        ? {}
        : { onOpenChange: (next: boolean) => onOpenChange(next) })}
    >
      {trigger === undefined ? null : (
        <Available disabled={disabled} reason={disabledReason}>
          {typeof trigger === "string" ? (
            <DialogTrigger disabled={disabled} render={<Button variant="outline" size="sm" />}>
              {trigger}
            </DialogTrigger>
          ) : (
            <DialogTrigger disabled={disabled} render={trigger} />
          )}
        </Available>
      )}
      <DialogContent data-slot="page-dialog" className={cn(WIDTHS[size], className)}>
        <DialogHeader className="pe-8">
          <DialogTitle>{title}</DialogTitle>
          {description === undefined ? null : <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div data-slot="page-dialog-body" className="-mx-4 min-h-0 overflow-y-auto px-4">
          {children}
        </div>
        {footer === undefined ? null : <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </DialogRoot>
  );
}
