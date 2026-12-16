import type { FieldDef, ResourceDef } from "@admigo/core";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { statusStyle, useSettings } from "@/shared/config";
import type { LifecycleTimelineSetting, StatusStyle } from "@/shared/config";
import { useFormat, useLabel } from "@/shared/i18n";
import { useMinute } from "@/shared/lib";
import { StatusGlyph } from "@/shared/ui/identity";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/ui/shadcn";
import { endsBadly } from "../model/enum-states";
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

const ENDED: StatusStyle = { glyph: "filled", hue: "neutral" };
const CALLED_OFF: StatusStyle = { glyph: "slashed", hue: "red" };

type EndTone = "danger" | "neutral";

function useEnding(def: ResourceDef, field: FieldDef): (value: string) => StatusStyle {
  const { statuses } = useSettings();
  return (value) => {
    const own = statusStyle(statuses, def.name, field.name, value);
    if (own?.hue === "red") return own;
    if (endsBadly(value)) return { glyph: own?.glyph ?? CALLED_OFF.glyph, hue: CALLED_OFF.hue };
    return own ?? ENDED;
  };
}

function endTone(style: StatusStyle): EndTone {
  return style.hue === "red" ? "danger" : "neutral";
}

function StepDot({
  state,
  ending,
}: {
  readonly state: TimelineStep["state"];
  readonly ending?: StatusStyle | undefined;
}): ReactElement {
  if (state === "ended") {
    return (
      <span className="flex size-4 shrink-0 items-center justify-center">
        <StatusGlyph kind={(ending ?? ENDED).glyph} hue={(ending ?? ENDED).hue} />
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full border",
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

function StepLine({
  state,
  leaving,
}: {
  readonly state: TimelineStep["state"];
  readonly leaving: boolean;
}): ReactElement {
  return (
    <span
      aria-hidden
      className={cn(
        "mx-1.5 flex-1",
        leaving
          ? "h-0 border-t border-dashed border-border-strong"
          : cn("h-px", state === "done" ? "bg-primary" : "bg-border"),
      )}
    />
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
  const ending = useEnding(def, field);
  const plan = lifecycleTimeline(field, record, setting);
  if (plan.steps.length < MIN_STEPS) return null;
  const last = plan.steps.length - 1;
  return (
    <div
      data-slot="lifecycle-timeline"
      data-off-path={plan.offPath ? "" : undefined}
      className={cn("min-w-0 overflow-x-auto [scrollbar-width:none]", className)}
    >
      <ol
        aria-label={t(($) => $.record.progress, { field: label.field(def, field) })}
        className="flex min-w-max items-start"
      >
        {plan.steps.map((step, index) => {
          const style = step.state === "ended" ? ending(step.value) : undefined;
          const here = step.state === "current" || step.state === "ended";
          return (
            <li
              key={step.value}
              data-slot="lifecycle-step"
              data-state={step.state}
              data-tone={style === undefined ? undefined : endTone(style)}
              aria-current={here ? "step" : undefined}
              className="flex min-w-24 flex-1 flex-col gap-1 last:min-w-0 last:flex-none"
            >
              <span className="flex h-4 items-center">
                <StepDot state={step.state} ending={style} />
                {index === last ? null : (
                  <StepLine state={step.state} leaving={plan.steps[index + 1]?.state === "ended"} />
                )}
              </span>
              <span
                className={cn(
                  "pe-3 text-xs whitespace-nowrap",
                  step.state === "next" ? "text-text-secondary" : "font-medium text-text-strong",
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
          );
        })}
      </ol>
    </div>
  );
}
