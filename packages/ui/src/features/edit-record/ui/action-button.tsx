import { cn } from "cn";
import { useLayoutEffect, useRef, useState } from "react";
import type { ReactElement, ReactNode, RefObject } from "react";
import { useFormContext } from "react-hook-form";
import type { UseFormReturn } from "react-hook-form";
import { Denied } from "@/entities/resource";
import { useAdmin } from "@/shared/api";
import { useLabel } from "@/shared/i18n";
import { Callout } from "@/shared/ui/blocks";
import { Button, buttonVariants } from "@/shared/ui/shadcn";
import { answerValue } from "../model/action-context";
import { useActionRunner } from "../model/use-action";
import type { ActionFeedback as Feedback, ActionInput, ActionOptions } from "../model/use-action";
import { ActionFeedback } from "./action-feedback";
import { Placed } from "./outcome-target";
import { safeHref, webHref } from "@/shared/lib";

export interface ActionButtonProps extends ActionOptions {
  readonly operation: string;
  readonly input?: ActionInput;
  readonly label?: string;
  readonly pendingLabel?: string;
  readonly pendingText?: string;
  readonly validate?: () => string | undefined;
  readonly validateForm?: boolean;
  readonly validateAs?: "text" | "callout";
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly icon?: ReactNode;
  readonly variant?: "default" | "outline" | "secondary" | "ghost" | "destructive";
  readonly size?: "default" | "sm";
  readonly className?: string;
  readonly open?: { readonly path?: string; readonly label: string };
  readonly feedbackTarget?: RefObject<HTMLElement | null>;
}

const NO_INPUT: ActionInput = {};

function shownFeedback(
  refusal: string | undefined,
  running: string | undefined,
  outcome: Feedback | undefined,
): Feedback | undefined {
  if (refusal !== undefined) return { ok: false, message: refusal };
  if (running !== undefined) return { ok: true, message: running };
  return outcome;
}

export function ActionButton({
  operation: operationId,
  input = NO_INPUT,
  label,
  pendingLabel,
  pendingText,
  validate,
  validateForm = false,
  validateAs = "text",
  disabled = false,
  disabledReason,
  icon,
  variant = "outline",
  size = "default",
  className,
  open,
  feedbackTarget,
  ...options
}: ActionButtonProps): ReactElement {
  const admin = useAdmin();
  const labels = useLabel();
  const [granted, setGranted] = useState<string | undefined>(undefined);
  const [refusal, setRefusal] = useState<string | undefined>(undefined);
  const action = useActionRunner(operationId, {
    ...options,
    onFinished: (finished) => {
      options.onFinished?.(finished);
      if (open !== undefined && finished.ok)
        setGranted(webHref(answerValue(finished.answer, open.path)));
    },
  });
  const form: UseFormReturn | null = useFormContext();
  const latest = useRef(input);
  useLayoutEffect(() => {
    latest.current = input;
  });
  const operation = admin.config.operations.find((candidate) => candidate.id === operationId);
  const text = label ?? (operation === undefined ? operationId : labels.operation(operation));
  const grantedHref = granted === undefined ? undefined : safeHref(granted);
  if (open !== undefined && grantedHref !== undefined)
    return (
      <a
        href={grantedHref}
        target="_blank"
        rel="noopener noreferrer"
        data-slot="action-button"
        className={cn(buttonVariants({ variant, size }), className)}
      >
        {icon}
        {open.label}
      </a>
    );
  const button = (
    <Button
      type="button"
      data-slot="action-button"
      variant={variant}
      size={size}
      className={className}
      disabled={disabled || action.pending}
      aria-busy={action.pending || undefined}
      onClick={async () => {
        if (
          validateForm &&
          form !== null &&
          !(await form.trigger(undefined, { shouldFocus: true }))
        )
          return;
        const problem = validate?.();
        setRefusal(problem);
        if (problem === undefined) void action.start(() => latest.current);
      }}
    >
      {icon}
      {action.pending ? (pendingLabel ?? text) : text}
    </Button>
  );
  return (
    <>
      {disabled && disabledReason !== undefined ? (
        <Denied reason={disabledReason}>{button}</Denied>
      ) : (
        button
      )}
      <Placed target={feedbackTarget}>
        {refusal !== undefined && validateAs === "callout" ? (
          <Callout tone="danger" title={refusal} />
        ) : (
          <ActionFeedback
            feedback={shownFeedback(
              refusal,
              action.pending ? pendingText : undefined,
              action.feedback,
            )}
          />
        )}
      </Placed>
    </>
  );
}
