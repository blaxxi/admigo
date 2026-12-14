import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { Toggle } from "@base-ui/react/toggle";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";

export interface SelectListItem {
  readonly value: string;
  readonly label: string;
  readonly sublabel?: string;
  readonly media?: ReactNode;
  readonly marker?: {
    readonly tone: "attention" | "positive" | "negative";
    readonly label: string;
  };
}

export interface SelectListProps {
  readonly items: readonly SelectListItem[];
  readonly value: string | undefined;
  readonly onValueChange: (value: string) => void;
  readonly label: string;
  readonly orientation?: "vertical" | "horizontal";
  readonly selectOnFocus?: boolean;
  readonly className?: string;
}

const MARKERS: Readonly<Record<NonNullable<SelectListItem["marker"]>["tone"], string>> = {
  attention: "bg-warning",
  positive: "bg-success",
  negative: "bg-destructive",
};

export function SelectList({
  items,
  value,
  onValueChange,
  label,
  orientation = "vertical",
  selectOnFocus = false,
  className,
}: SelectListProps): ReactElement {
  return (
    <ToggleGroupPrimitive
      aria-label={label}
      data-slot="select-list"
      data-orientation={orientation}
      orientation={orientation}
      value={value === undefined ? [] : [value]}
      onValueChange={(next) => {
        const picked = next.at(-1);
        if (typeof picked === "string") onValueChange(picked);
      }}
      className={cn(
        "flex gap-1",
        orientation === "vertical" ? "flex-col" : "flex-row overflow-x-auto",
        className,
      )}
    >
      {items.map((item) => (
        <Toggle
          key={item.value}
          value={item.value}
          data-slot="select-list-item"
          {...(selectOnFocus
            ? {
                onFocus: () => {
                  if (item.value !== value) onValueChange(item.value);
                },
              }
            : {})}
          className="group/item relative flex min-h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-sm text-text-secondary outline-none transition-colors duration-instant hover:bg-fill-subtle hover:text-text-strong focus-visible:focus-ring aria-pressed:bg-fill aria-pressed:text-text-strong"
        >
          {item.media === undefined ? null : (
            <span data-slot="select-list-media" className="flex shrink-0 items-center">
              {item.media}
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-medium">{item.label}</span>
            {item.sublabel === undefined ? null : (
              <span className="truncate text-xs text-text-tertiary">{item.sublabel}</span>
            )}
          </span>
          {item.marker === undefined ? null : (
            <span data-slot="select-list-marker" className="flex shrink-0 items-center">
              <span
                aria-hidden
                className={cn("size-1.5 rounded-full", MARKERS[item.marker.tone])}
              />
              <span className="sr-only">{item.marker.label}</span>
            </span>
          )}
        </Toggle>
      ))}
    </ToggleGroupPrimitive>
  );
}
