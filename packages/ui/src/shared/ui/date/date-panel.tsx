import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import type { DateRange } from "react-day-picker";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import type { DateEntry } from "@/shared/lib/format/date-entry";
import { TimePicker, TimePickerColumns, TimePickerPanel } from "@/shared/ui/reui/time-picker";
import { Button } from "@/shared/ui/shadcn/button";
import { Calendar } from "./calendar";
import {
  boundDay,
  isDay,
  isInstant,
  isoDay,
  localDay,
  navigationWindow,
  useCalendarLocale,
} from "./date-calendar";

export type DateKind = "date" | "datetime";
export type DateFacing = "past" | "future";

export interface DateBounds {
  readonly min?: string;
  readonly max?: string;
}

interface Preset {
  readonly id: string;
  readonly label: string;
  readonly days: number;
}

const WEEK = 7;
const MONTH = 30;
const TIME_ROWS = "[--time-picker-rows:7]";

const ROVING_DAY = '[data-slot="date-panel"] [role="grid"] button[tabindex="0"]';

export function focusableDay(): HTMLElement | true {
  return document.querySelector<HTMLElement>(ROVING_DAY) ?? true;
}

export function dayOf(kind: DateKind, value: unknown, entry: DateEntry): string | undefined {
  if (kind === "date") return isDay(value) ? value : undefined;
  return isInstant(value) ? entry.splitInstant(value).day : undefined;
}

export function timeOf(value: unknown, entry: DateEntry): string | undefined {
  return isInstant(value) ? entry.splitInstant(value).time : undefined;
}

export function currentTime(entry: DateEntry): string {
  return entry.splitInstant(new Date().toISOString()).time;
}

export function inBounds(day: string, bounds: DateBounds, entry: DateEntry): boolean {
  const min = boundDay(bounds.min, entry);
  const max = boundDay(bounds.max, entry);
  return (min === undefined || day >= min) && (max === undefined || day <= max);
}

export function displayValue(kind: DateKind, value: unknown, entry: DateEntry): string {
  if (typeof value !== "string" || value === "") return "";
  if (kind === "date") return isDay(value) ? entry.formatDay(value) : value;
  return isInstant(value) ? entry.formatInstant(value) : value;
}

export function useTimeLabels() {
  const { t } = useTranslation();
  return {
    labels: {
      hour: t(($) => $.form.date.hour),
      minute: t(($) => $.form.date.minute),
      period: t(($) => $.form.date.period),
      am: t(($) => $.form.date.am),
      pm: t(($) => $.form.date.pm),
      panelLabel: t(($) => $.form.date.time),
      openPicker: t(($) => $.form.date.time),
      clear: t(($) => $.form.date.clear),
    },
  };
}

function useCalendarFrame(bounds: DateBounds, selected: Date | undefined) {
  const { entry } = useFormat();
  const locale = useCalendarLocale();
  const min = localDay(boundDay(bounds.min, entry));
  const max = localDay(boundDay(bounds.max, entry));
  const disabled = [
    ...(min === undefined ? [] : [{ before: min }]),
    ...(max === undefined ? [] : [{ after: max }]),
  ];
  return {
    ...locale,
    ...navigationWindow(locale.today ?? new Date(), min, max, selected),
    disabled,
  };
}

function PresetRow({
  presets,
  bounds,
  onPick,
  onClear,
  clearable,
  footnote,
}: {
  readonly presets: readonly Preset[];
  readonly bounds: DateBounds;
  readonly onPick: (day: string, preset: Preset) => void;
  readonly onClear: () => void;
  readonly clearable: boolean;
  readonly footnote?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { entry } = useFormat();
  const today = entry.today();
  return (
    <div
      data-slot="date-presets"
      className="flex flex-wrap items-center gap-0.5 border-t border-border p-1"
    >
      {presets.map((preset) => {
        const day = entry.shiftDay(today, preset.days);
        return (
          <Button
            key={preset.id}
            type="button"
            size="sm"
            variant="ghost"
            disabled={!inBounds(day, bounds, entry)}
            onClick={() => onPick(day, preset)}
            className="text-xs text-text-secondary transition-colors duration-instant hover:text-text-strong"
          >
            {preset.label}
          </Button>
        );
      })}
      <span className="ms-auto flex items-center gap-2">
        {footnote}
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          disabled={!clearable}
          aria-label={t(($) => $.form.date.clear)}
          title={t(($) => $.form.date.clear)}
          onClick={onClear}
          className="text-icon transition-colors duration-instant hover:text-text-strong"
        >
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
        </Button>
      </span>
    </div>
  );
}

function ZoneNote(): ReactElement {
  const { t } = useTranslation();
  const { entry } = useFormat();
  return (
    <span data-slot="date-zone" className="text-xs whitespace-nowrap text-text-tertiary">
      {t(($) => $.form.date.zone, { zone: entry.zoneName() })}
    </span>
  );
}

export interface DatePanelProps extends DateBounds {
  readonly kind: DateKind;
  readonly facing?: DateFacing;
  readonly value: unknown;
  readonly header?: ReactNode;
  readonly autoFocus?: boolean;
  readonly onChange: (value: string | null, picked: boolean) => void;
}

export function DatePanel({
  kind,
  facing = "future",
  value,
  min,
  max,
  header,
  autoFocus = true,
  onChange,
}: DatePanelProps): ReactElement {
  const { t } = useTranslation();
  const { entry } = useFormat();
  const bounds = { min, max };
  const day = dayOf(kind, value, entry);
  const time = kind === "datetime" ? timeOf(value, entry) : undefined;
  const selected = localDay(day);
  const [month, setMonth] = useState<Date | undefined>(selected);
  const frame = useCalendarFrame(bounds, selected);
  const timeLabels = useTimeLabels();
  const emit = (nextDay: string, nextTime: string | undefined, picked: boolean) =>
    onChange(
      kind === "date"
        ? nextDay
        : entry.joinInstant(nextDay, nextTime ?? time ?? currentTime(entry)),
      picked,
    );
  const presets: readonly Preset[] =
    facing === "past"
      ? [
          { id: "today", label: t(($) => $.form.date.today), days: 0 },
          { id: "yesterday", label: t(($) => $.form.date.yesterday), days: -1 },
          { id: "week", label: t(($) => $.form.date.weekAgo), days: -WEEK },
        ]
      : [
          { id: "today", label: t(($) => $.form.date.today), days: 0 },
          { id: "tomorrow", label: t(($) => $.form.date.tomorrow), days: 1 },
          { id: "week", label: t(($) => $.form.date.inWeek), days: WEEK },
        ];
  return (
    <div data-slot="date-panel" className="mx-auto flex w-min flex-col">
      {header}
      <div className="flex max-sm:flex-col">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          autoFocus={autoFocus}
          {...frame}
          selected={selected}
          month={month ?? selected ?? frame.today}
          onMonthChange={setMonth}
          onSelect={(picked) => {
            if (picked === undefined) return;
            emit(isoDay(picked), undefined, kind === "date");
          }}
          className="bg-transparent"
        />
        {kind === "datetime" ? (
          <div className="flex justify-center border-border max-sm:border-t max-sm:pt-2 sm:border-s">
            <TimePicker
              value={time ?? null}
              hourCycle={entry.hourCycle}
              i18n={timeLabels}
              onValueChange={(next) => {
                if (next === null) return;
                emit(day ?? entry.today(), next, false);
              }}
            >
              <TimePickerPanel className={cn(TIME_ROWS, "p-1")}>
                <TimePickerColumns />
              </TimePickerPanel>
            </TimePicker>
          </div>
        ) : null}
      </div>
      <PresetRow
        presets={presets}
        bounds={bounds}
        clearable={value !== null && value !== undefined && value !== ""}
        footnote={kind === "datetime" ? <ZoneNote /> : undefined}
        onPick={(picked) => {
          setMonth(localDay(picked));
          emit(picked, undefined, kind === "date");
        }}
        onClear={() => onChange(null, true)}
      />
    </div>
  );
}

export interface DateRangeValue {
  readonly start: unknown;
  readonly end: unknown;
}

export interface DateRangePanelProps extends DateBounds {
  readonly kind: DateKind;
  readonly value: DateRangeValue;
  readonly months: 1 | 2;
  readonly times?: ReactNode;
  readonly onChange: (start: string | null, end: string | null) => void;
}

export function DateRangePanel({
  kind,
  value,
  min,
  max,
  months,
  times,
  onChange,
}: DateRangePanelProps): ReactElement {
  const { t } = useTranslation();
  const { entry } = useFormat();
  const bounds = { min, max };
  const startDay = dayOf(kind, value.start, entry);
  const endDay = dayOf(kind, value.end, entry);
  const range: DateRange | undefined =
    startDay === undefined ? undefined : { from: localDay(startDay), to: localDay(endDay) };
  const [month, setMonth] = useState<Date | undefined>(range?.from);
  const frame = useCalendarFrame(bounds, range?.from);
  const join = (day: string | undefined, current: unknown): string | null => {
    if (day === undefined) return null;
    if (kind === "date") return day;
    return entry.joinInstant(day, timeOf(current, entry) ?? currentTime(entry));
  };
  const presets: readonly Preset[] = [
    { id: "today", label: t(($) => $.form.date.today), days: 0 },
    { id: "week", label: t(($) => $.form.date.nextWeek), days: WEEK - 1 },
    { id: "month", label: t(($) => $.form.date.nextMonth), days: MONTH - 1 },
  ];
  const today = entry.today();
  return (
    <div data-slot="date-panel" className="mx-auto flex w-min flex-col">
      <Calendar
        mode="range"
        autoFocus
        numberOfMonths={months}
        {...frame}
        selected={range}
        month={month ?? range?.from ?? frame.today}
        onMonthChange={setMonth}
        onSelect={(picked) => {
          const from = picked?.from === undefined ? undefined : isoDay(picked.from);
          const to = picked?.to === undefined ? undefined : isoDay(picked.to);
          onChange(join(from, value.start), join(to ?? from, value.end));
        }}
        className="bg-transparent"
      />
      {times}
      <PresetRow
        presets={presets}
        bounds={bounds}
        clearable={startDay !== undefined || endDay !== undefined}
        footnote={kind === "datetime" ? <ZoneNote /> : undefined}
        onPick={(last, preset) => {
          const first = preset.days === 0 ? last : today;
          setMonth(localDay(first));
          onChange(join(first, value.start), join(last, value.end));
        }}
        onClear={() => onChange(null, null)}
      />
    </div>
  );
}
