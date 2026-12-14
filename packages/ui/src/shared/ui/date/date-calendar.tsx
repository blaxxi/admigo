import { format, isValid, parse } from "date-fns";
import { useMemo } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import type { DateEntry } from "@/shared/lib/format/date-entry";
import type { Calendar } from "@/shared/ui/shadcn/calendar";

const ISO_DAY = "yyyy-MM-dd";
const ISO_DAY_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const REFERENCE = new Date(2000, 0, 1);
const YEARS_BACK = 100;
const YEARS_AHEAD = 20;
const LAST_MONTH = 11;

export type CalendarProps = ComponentProps<typeof Calendar>;

export function localDay(day: string | undefined): Date | undefined {
  if (day === undefined) return undefined;
  const date = parse(day, ISO_DAY, REFERENCE);
  return isValid(date) ? date : undefined;
}

export function isoDay(date: Date): string {
  return format(date, ISO_DAY);
}

export function isDay(value: unknown): value is string {
  return typeof value === "string" && ISO_DAY_TEXT.test(value) && localDay(value) !== undefined;
}

export function isInstant(value: unknown): value is string {
  return (
    typeof value === "string" && !Number.isNaN(new Date(value).getTime()) && value.includes("T")
  );
}

export function boundDay(bound: string | undefined, entry: DateEntry): string | undefined {
  if (bound === undefined) return undefined;
  if (isDay(bound)) return bound;
  return isInstant(bound) ? entry.splitInstant(bound).day : undefined;
}

export function navigationWindow(
  today: Date,
  min: Date | undefined,
  max: Date | undefined,
  selected: Date | undefined,
): { readonly startMonth: Date; readonly endMonth: Date } {
  const year = today.getFullYear();
  const earliest = Math.min(year - YEARS_BACK, selected?.getFullYear() ?? year);
  const latest = Math.max(year + YEARS_AHEAD, selected?.getFullYear() ?? year);
  return {
    startMonth: min ?? new Date(earliest, 0, 1),
    endMonth: max ?? new Date(latest, LAST_MONTH, 1),
  };
}

export function useCalendarLocale(): Pick<
  CalendarProps,
  "lang" | "weekStartsOn" | "today" | "formatters" | "labels"
> {
  const { t } = useTranslation();
  const { locale, entry, dateFormat } = useFormat();
  const today = entry.today();
  return useMemo(() => {
    const caption = dateFormat({ month: "long", year: "numeric" });
    const monthName = dateFormat({ month: "short" });
    const yearName = dateFormat({ year: "numeric" });
    const weekday = dateFormat({ weekday: "narrow" });
    const weekdayLong = dateFormat({ weekday: "long" });
    const dayNumber = dateFormat({ day: "numeric" });
    const fullDay = dateFormat({ dateStyle: "full" });
    return {
      lang: locale,
      weekStartsOn: entry.weekStartsOn,
      today: localDay(today),
      formatters: {
        formatCaption: (month: Date) => caption.format(month),
        formatMonthDropdown: (month: Date) => monthName.format(month),
        formatYearDropdown: (year: Date) => yearName.format(year),
        formatWeekdayName: (day: Date) => weekday.format(day),
        formatDay: (day: Date) => dayNumber.format(day),
      },
      labels: {
        labelDayButton: (day: Date) => fullDay.format(day),
        labelGrid: (month: Date) => caption.format(month),
        labelWeekday: (day: Date) => weekdayLong.format(day),
        labelNext: () => t(($) => $.form.date.next),
        labelPrevious: () => t(($) => $.form.date.previous),
        labelMonthDropdown: () => t(($) => $.form.date.months),
        labelYearDropdown: () => t(($) => $.form.date.years),
      },
    };
  }, [locale, entry, today, dateFormat, t]);
}
