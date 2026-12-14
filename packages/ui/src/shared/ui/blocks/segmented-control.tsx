import { cn } from "cn";
import { useState } from "react";
import type { ReactElement } from "react";
import { FIELD_SURFACE, SegmentThumb } from "@/shared/ui/data";
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/shadcn";

export interface SegmentedOption {
  readonly value: string;
  readonly label: string;
  readonly title?: string;
}

export interface SegmentedControlProps {
  readonly label: string;
  readonly options: readonly SegmentedOption[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly className?: string;
}

export function SegmentedControl({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  className,
}: SegmentedControlProps): ReactElement {
  const [own, setOwn] = useState(defaultValue ?? options[0]?.value ?? "");
  const current = value ?? own;
  const keyOf = (option: string) => `option:${option}`;
  return (
    <ToggleGroup
      data-slot="segmented-control"
      aria-label={label}
      value={[keyOf(current)]}
      onValueChange={(next) => {
        const key = next.at(-1);
        const picked = options.find((option) => keyOf(option.value) === key)?.value;
        if (picked === undefined || picked === current) return;
        setOwn(picked);
        onValueChange?.(picked);
      }}
      spacing={0.5}
      className={cn(
        FIELD_SURFACE,
        "relative grid h-(--control-h) w-fit max-h-(--control-h) max-w-full flex-none auto-cols-fr grid-flow-col self-start p-0.5",
        className,
      )}
    >
      <SegmentThumb className="rounded-sm bg-fill shadow-edge" />
      {options.map((option) => (
        <ToggleGroupItem
          key={option.value}
          value={keyOf(option.value)}
          {...(option.title === undefined ? {} : { title: option.title })}
          className="relative h-full min-w-0 rounded-sm px-2.5 text-sm text-text-secondary transition-colors duration-fast hover:bg-transparent hover:text-text-strong aria-pressed:bg-transparent aria-pressed:text-text-strong"
        >
          <span className="truncate">{option.label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
