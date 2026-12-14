import type { FieldDef, ResourceDef } from "@admigo/core";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "@/shared/config";
import type { LifecycleTimelineSetting } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { useMinute } from "@/shared/lib";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { lifecycleTimeline } from "../model/lifecycle";
import type { TimelineStep } from "../model/lifecycle";

type Row = Readonly<Record<string, unknown>>;

const MIN_STEPS = 2;
const TIP_DELAY_MS = 400;

export interface TimelineChoice {
  readonly field: FieldDef;
  readonly setting: LifecycleTimelineSetting;
}

export function useTimelineChoice(
  def: ResourceDef,
  name?: string,
  given?: LifecycleTimelineSetting | boolean,
): TimelineChoice | undefined {
  const { fields } = useSettings();
  const own = fields?.[def.name];
  const field = def.fields.find((candidate) =>
    name === undefined ? Boolean(own?.[candidate.name]?.timeline) : candidate.name === name,
  );
  if (field === undefined) return undefined;
  const setting = given ?? own?.[field.name]?.timeline;
  if (setting === undefined || setting === false) return undefined;
  return { field, setting: setting === true ? {} : setting };
}

function StepDot({ state }: { readonly state: TimelineStep["state"] }): ReactElement {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full border group-data-[off-path]/timeline:opacity-60",
        state === "done" && "border-primary bg-primary text-primary-foreground",
        state === "current" && "border-primary bg-background",
        state === "next" && "border-border-strong bg-background",
      )}
    >
      {state === "done" ? (
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-2.5" />
      ) : null}
      {state === "current" ? <span className="size-1.5 rounded-full bg-primary" /> : null}
    </span>
  );
}

function StepDate({
  def,
  step,
}: {
  readonly def: ResourceDef;
  readonly step: TimelineStep;
}): ReactElement | null {
  const { t } = useTranslation();
  const format = useFormat();
  const label = useLabel();
  const now = new Date(useMinute());
  if (step.at === undefined) return null;
  const text = format.listDate(step.at, now);
  const time = (
    <time dateTime={step.at} className="text-xs text-text-secondary tabular-nums">
      {text}
    </time>
  );
  if (step.from === undefined) return time;
  const source = def.fields.find((candidate) => candidate.name === step.from);
  const named = source === undefined ? step.from : label.field(def, source);
  const note = t(($) => $.record.stepDateFrom, { field: named });
  return (
    <Tooltip>
      <TooltipTrigger
        delay={TIP_DELAY_MS}
        render={<span className="w-fit rounded-sm outline-none focus-visible:focus-ring" />}
        tabIndex={0}
      >
        {time}
        <span className="sr-only">{note}</span>
      </TooltipTrigger>
      <TooltipContent>{note}</TooltipContent>
    </Tooltip>
  );
}

export function TimelineBar({
  def,
  record,
  choice,
  className,
}: {
  readonly def: ResourceDef;
  readonly record: Row;
  readonly choice: TimelineChoice;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const label = useLabel();
  const { field, setting } = choice;
  const plan = lifecycleTimeline(field, record, setting);
  if (plan.steps.length < MIN_STEPS) return null;
  const last = plan.steps.length - 1;
  return (
    <div
      data-slot="lifecycle-timeline"
      data-off-path={plan.offPath ? "" : undefined}
      className={cn("group/timeline min-w-0 overflow-x-auto [scrollbar-width:none]", className)}
    >
      <ol
        aria-label={t(($) => $.record.progress, { field: label.field(def, field) })}
        className="flex min-w-max items-start"
      >
        {plan.steps.map((step, index) => (
          <li
            key={step.value}
            data-slot="lifecycle-step"
            data-state={step.state}
            aria-current={step.state === "current" ? "step" : undefined}
            className="flex min-w-24 flex-1 flex-col gap-1 last:min-w-0 last:flex-none"
          >
            <span className="flex h-4 items-center">
              <StepDot state={step.state} />
              {index === last ? null : (
                <span
                  aria-hidden
                  className={cn(
                    "mx-1.5 h-px flex-1 group-data-[off-path]/timeline:opacity-60",
                    step.state === "done" ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </span>
            <span
              className={cn(
                "pe-3 text-xs whitespace-nowrap",
                step.state === "next" || plan.offPath
                  ? "text-text-secondary"
                  : "font-medium text-text-strong",
              )}
            >
              {label.enumValue(def, field, step.value)}
              {step.state === "next" ? null : (
                <span className="sr-only">
                  {step.state === "done"
                    ? t(($) => $.record.stepDone)
                    : t(($) => $.record.stepCurrent)}
                </span>
              )}
            </span>
            <StepDate def={def} step={step} />
          </li>
        ))}
      </ol>
    </div>
  );
}
