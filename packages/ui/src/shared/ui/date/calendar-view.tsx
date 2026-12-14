import { setMonth, setYear } from "date-fns";
import type { ReactElement } from "react";
import { useDayPicker } from "react-day-picker";
import type { DropdownProps } from "react-day-picker";
import { Calendar } from "@/shared/ui/shadcn/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/shadcn/select";
import type { CalendarProps } from "./date-calendar";

function CaptionSelect({
  unit,
  options,
  value,
  disabled,
  "aria-label": label,
}: DropdownProps & { readonly unit: "month" | "year" }): ReactElement {
  const { months, goToMonth } = useDayPicker();
  const shown = months[0]?.date;
  const items = (options ?? []).map((option) => ({
    value: String(option.value),
    label: option.label,
    disabled: option.disabled,
  }));
  return (
    <Select
      value={String(value)}
      items={items}
      disabled={disabled}
      onValueChange={(next) => {
        if (shown === undefined || next === null) return;
        const picked = Number(next);
        goToMonth(unit === "month" ? setMonth(shown, picked) : setYear(shown, picked));
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        className="h-7 gap-1 rounded-sm transition-colors duration-instant border-0 bg-transparent px-1.5 font-medium text-text-strong hover:bg-fill-subtle dark:bg-transparent dark:hover:bg-fill-subtle"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-64 min-w-24">
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} disabled={item.disabled}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function MonthsSelect(props: DropdownProps): ReactElement {
  return <CaptionSelect unit="month" {...props} />;
}

function YearsSelect(props: DropdownProps): ReactElement {
  return <CaptionSelect unit="year" {...props} />;
}

export function CalendarView({ components, ...props }: CalendarProps): ReactElement {
  return (
    <Calendar
      {...props}
      components={{ MonthsDropdown: MonthsSelect, YearsDropdown: YearsSelect, ...components }}
    />
  );
}
