import { useState } from "react";
import type { ReactElement, ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { OutcomeSinkProvider } from "../model/outcome-sink";
import type { ActionFeedback as Feedback } from "../model/use-action";
import { ActionFeedback } from "./action-feedback";

export function Placed({
  target,
  children,
}: {
  readonly target: RefObject<HTMLElement | null> | undefined;
  readonly children: ReactElement;
}): ReactNode {
  if (target === undefined) return children;
  return target.current === null ? null : createPortal(children, target.current);
}

export interface OutcomeTargetProps {
  readonly target: RefObject<HTMLElement | null>;
  readonly actions?: readonly string[];
  readonly children: ReactNode;
}

export function OutcomeTarget({ target, actions, children }: OutcomeTargetProps): ReactElement {
  const [feedback, setFeedback] = useState<Feedback | undefined>(undefined);
  return (
    <OutcomeSinkProvider
      sink={{ report: setFeedback, successes: true, ...(actions === undefined ? {} : { actions }) }}
    >
      {children}
      <Placed target={target}>
        <ActionFeedback feedback={feedback} />
      </Placed>
    </OutcomeSinkProvider>
  );
}
