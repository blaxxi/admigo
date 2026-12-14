import { cn } from "cn";
import type { ReactElement } from "react";
import { Button } from "@/shared/ui/shadcn";
import type { ActionFeedback as Feedback } from "../model/use-action";

export interface ActionFeedbackProps {
  readonly feedback: Feedback | undefined;
  readonly className?: string;
}

export function ActionFeedback({ feedback, className }: ActionFeedbackProps): ReactElement | null {
  if (feedback === undefined) return null;
  return (
    <span
      role={feedback.ok ? "status" : "alert"}
      data-slot="action-feedback"
      className={cn(
        "inline-flex flex-wrap items-center gap-2 text-xs",
        feedback.ok ? "text-text-secondary" : "text-destructive-foreground",
        className,
      )}
    >
      <span data-slot="action-feedback-message">{feedback.message}</span>
      {feedback.reload === undefined ? null : (
        <Button type="button" variant="outline" size="sm" onClick={feedback.reload.run}>
          {feedback.reload.label}
        </Button>
      )}
    </span>
  );
}
