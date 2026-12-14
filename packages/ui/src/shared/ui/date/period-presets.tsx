import type { ReactElement } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/shadcn";

export interface PeriodPresetOption {
  readonly value: string;
  readonly label: string;
}

export interface PeriodPresetsProps {
  readonly label: string;
  readonly value: string | undefined;
  readonly options: readonly PeriodPresetOption[];
  readonly onChange: (value: string) => void;
}

export function PeriodPresets({
  label,
  value,
  options,
  onChange,
}: PeriodPresetsProps): ReactElement {
  return (
    <ToggleGroup
      data-slot="period-presets"
      aria-label={label}
      value={value === undefined ? [] : [value]}
      onValueChange={(next) => {
        const picked = next.at(-1);
        if (picked !== undefined) onChange(String(picked));
      }}
      spacing={0.5}
      className="grid w-full grid-cols-2 gap-0.5"
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={option.value}
          className="h-7 min-w-0 justify-start rounded-sm px-2 text-sm font-normal text-text-secondary transition-colors duration-instant hover:bg-fill-subtle hover:text-text-strong aria-pressed:bg-fill aria-pressed:font-medium aria-pressed:text-text-strong"
        >
          <span className="truncate">{option.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
