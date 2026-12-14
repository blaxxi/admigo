import { createContext, createElement, use } from "react";
import type { ReactElement, ReactNode } from "react";
import { entryMatches } from "./placement";
import type { PlacedAction } from "./placement";
import type { ActionFeedback } from "./use-action";

export type FailureSink = (feedback: ActionFeedback | undefined) => void;

export interface OutcomeSink {
  readonly report: FailureSink;
  readonly actions?: readonly string[];
  readonly successes?: boolean;
}

const OutcomeSinksContext = createContext<readonly OutcomeSink[]>([]);

export function OutcomeSinkProvider({
  sink,
  children,
}: {
  readonly sink: OutcomeSink;
  readonly children: ReactNode;
}): ReactElement {
  const outer = use(OutcomeSinksContext);
  return createElement(OutcomeSinksContext, { value: [...outer, sink] }, children);
}

export function useOutcomeSinks(): readonly OutcomeSink[] {
  return use(OutcomeSinksContext);
}

function named(sink: OutcomeSink, placed: PlacedAction): boolean {
  return sink.actions?.some((key) => entryMatches(placed, key)) === true;
}

function sinkFor(
  sinks: readonly OutcomeSink[],
  placed: PlacedAction,
  success: boolean,
): OutcomeSink | undefined {
  const fits = (sink: OutcomeSink) => !success || sink.successes === true;
  const inner = [...sinks].reverse();
  return (
    inner.find((sink) => fits(sink) && named(sink, placed)) ??
    inner.find((sink) => fits(sink) && sink.actions === undefined)
  );
}

export function failureSink(
  sinks: readonly OutcomeSink[],
  placed: PlacedAction,
): FailureSink | undefined {
  return sinkFor(sinks, placed, false)?.report;
}

export function successSink(
  sinks: readonly OutcomeSink[],
  placed: PlacedAction,
): FailureSink | undefined {
  return sinkFor(sinks, placed, true)?.report;
}
