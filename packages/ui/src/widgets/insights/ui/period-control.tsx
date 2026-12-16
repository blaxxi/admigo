import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { format as formatDate, parseISO } from "date-fns";
import { useState } from "react";
import type { ReactElement } from "react";
import type { DateRange } from "react-day-picker";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import type { PeriodChoice, PeriodPreset, PeriodWindows } from "@/shared/lib";
import { SegmentedControl } from "@/shared/ui/blocks";
import { Button, Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn";
import { Calendar, PeriodPresets, preloadCalendar, useCalendarLocale } from "@/shared/ui/date";
import { useWindowLabel } from "../model/period";
import type { CompleteControls, Granularity } from "../model/period";

const GRANULARITIES: readonly Granularity[] = ["auto", "day", "week", "month"];
const CUSTOM = "custom";
const ISO_DATE = "yyyy-MM-dd";

type OverviewControls = CompleteControls;

function Setting({
  label,
  slot,
  children,
}: {
  readonly label: string;
  readonly slot?: string;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <div data-slot={slot} className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      {children}
    </div>
  );
}

function rangeOf(choice: PeriodChoice): DateRange | undefined {
  return choice.preset === "custom"
    ? { from: parseISO(choice.from), to: parseISO(choice.to) }
    : undefined;
}

export function useRangeText(): (windows: PeriodWindows) => string {
  const { t } = useTranslation();
  const label = useWindowLabel();
  return (windows) =>
    windows.current.start === null
      ? ""
      : [
          label(windows.current),
          ...(windows.previous === undefined
            ? []
            : [t(($) => $.dashboard.period.versus, { range: label(windows.previous) })]),
        ].join(" · ");
}

export function useChoiceLabel(): (choice: PeriodChoice, windows: PeriodWindows) => string {
  const { t } = useTranslation();
  const label = useWindowLabel();
  return (choice, windows) =>
    choice.preset === "custom"
      ? label(windows.current)
      : t(($) => $.dashboard.period.presets[choice.preset]);
}

export function PeriodControl({ controls }: { readonly controls: OverviewControls }): ReactElement {
  const { t } = useTranslation();
  const { entry, timeZone, zone, foreignZone } = useFormat();
  const calendar = useCalendarLocale();
  const choiceLabel = useChoiceLabel();
  const rangeText = useRangeText();
  const { choice, windows, granularity, presets } = controls;
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(undefined);
  const custom = picking || choice.preset === "custom";
  const name = choiceLabel(choice, windows);
  const parts = [
    name,
    ...(granularity === "auto" ? [] : [t(($) => $.dashboard.granularity[granularity])]),
  ].join(" · ");
  const { compare } = windows;
  const summary =
    compare === "none" || controls.compares.length === 0
      ? parts
      : `${parts} · ${t(($) => $.dashboard.comparison.summary[compare])}`;
  const pick = (preset: PeriodPreset) => {
    if (preset === "custom") {
      setPicking(true);
      return;
    }
    setPicking(false);
    controls.setChoice({ preset, compare: choice.compare });
  };
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) return;
        setPicking(false);
        setDraft(undefined);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            data-slot="period-control"
            onPointerEnter={preloadCalendar}
            onFocus={preloadCalendar}
            aria-label={`${t(($) => $.dashboard.period.label)}: ${summary}`}
            className="h-(--control-h) min-w-0 shrink"
          />
        }
      >
        <span className="truncate">{summary}</span>
        <HugeiconsIcon
          data-slot="chevron"
          icon={ArrowDown01Icon}
          strokeWidth={1.5}
          className="size-3 text-icon"
        />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-76 gap-3 p-3">
        {windows.current.start === null ? null : (
          <p data-slot="period-summary" className="text-xs text-text-secondary tabular-nums">
            {rangeText(windows)}
          </p>
        )}
        <Setting label={t(($) => $.dashboard.period.label)}>
          <PeriodPresets
            label={t(($) => $.dashboard.period.label)}
            value={custom ? CUSTOM : choice.preset}
            options={presets.map((preset) => ({
              value: preset,
              label: t(($) => $.dashboard.period.presets[preset]),
            }))}
            onChange={(next) => {
              const preset = presets.find((candidate) => candidate === next);
              if (preset !== undefined) pick(preset);
            }}
          />
        </Setting>
        {custom ? (
          <Calendar
            {...calendar}
            mode="range"
            numberOfMonths={1}
            selected={draft ?? rangeOf(choice)}
            defaultMonth={(draft ?? rangeOf(choice))?.from}
            disabled={{ after: parseISO(entry.today()) }}
            className="-mx-1 p-0"
            onSelect={(range) => {
              setDraft(range);
              if (range?.from === undefined || range.to === undefined) return;
              if (range.from.getTime() === range.to.getTime() && draft?.from === undefined) return;
              controls.setChoice({
                preset: "custom",
                from: formatDate(range.from, ISO_DATE),
                to: formatDate(range.to, ISO_DATE),
                compare: choice.compare,
              });
            }}
          />
        ) : null}
        {controls.intervals ? (
          <Setting label={t(($) => $.dashboard.granularity.label)}>
            <SegmentedControl
              className="w-full"
              label={t(($) => $.dashboard.granularity.label)}
              value={granularity}
              options={GRANULARITIES.map((value) => ({
                value,
                label: t(($) => $.dashboard.granularity[value]),
              }))}
              onValueChange={(next) => {
                const value = GRANULARITIES.find((candidate) => candidate === next);
                if (value !== undefined) controls.setGranularity(value);
              }}
            />
          </Setting>
        ) : null}
        {choice.preset === "all" || controls.compares.length < 2 ? null : (
          <Setting label={t(($) => $.dashboard.comparison.label)} slot="period-compare">
            <SegmentedControl
              className="w-full"
              label={t(($) => $.dashboard.comparison.label)}
              value={choice.compare}
              options={controls.compares.map((value) => ({
                value,
                label: t(($) => $.dashboard.comparison.short[value]),
                title: t(($) => $.dashboard.comparison[value]),
              }))}
              onValueChange={(next) => {
                const compare = controls.compares.find((candidate) => candidate === next);
                if (compare !== undefined) controls.setChoice({ ...choice, compare });
              }}
            />
          </Setting>
        )}
        {foreignZone ? (
          <p data-slot="period-zone" className="text-xs text-text-tertiary">
            {t(($) => $.dashboard.period.zone, { zone: zone(timeZone) })}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function PeriodSegments({ controls }: { readonly controls: OverviewControls }): ReactElement {
  const { t } = useTranslation();
  const { choice, presets } = controls;
  const shown = presets.filter((preset) => preset !== "custom");
  return (
    <SegmentedControl
      label={t(($) => $.dashboard.period.label)}
      value={choice.preset}
      options={shown.map((preset) => ({
        value: preset,
        label: t(($) => $.dashboard.period.short[preset]),
        title: t(($) => $.dashboard.period.presets[preset]),
      }))}
      onValueChange={(next) => {
        const preset = shown.find((candidate) => candidate === next);
        if (preset !== undefined) controls.setChoice({ preset, compare: choice.compare });
      }}
    />
  );
}

export function PeriodBar({ controls }: { readonly controls: OverviewControls }): ReactElement {
  const rangeText = useRangeText();
  const label = useWindowLabel();
  const { timeZone, zone } = useFormat();
  const { windows, caption } = controls;
  const range =
    caption === undefined || windows.current.start === null
      ? rangeText(windows)
      : caption({
          current: label(windows.current),
          ...(windows.previous === undefined ? {} : { previous: label(windows.previous) }),
          timeZone: zone(timeZone),
        });
  return (
    <span className="flex min-w-0 items-center justify-end gap-3">
      {range === "" || range === null || range === undefined ? null : (
        <span
          data-slot="period-range"
          className="truncate text-xs text-text-secondary tabular-nums max-sm:hidden"
        >
          {range}
        </span>
      )}
      {controls.variant === "segmented" ? (
        <PeriodSegments controls={controls} />
      ) : (
        <PeriodControl controls={controls} />
      )}
    </span>
  );
}
