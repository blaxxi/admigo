import { cn } from "cn";
import type { ReactElement } from "react";
import { useController, useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { DateRangeField } from "@/shared/ui/date";
import { dateBounds } from "../model/date-ranges";
import type { DateRange } from "../model/date-ranges";
import { FIELD_SURFACE } from "@/shared/ui/data";
import { height } from "./field-shell";

const SURFACE = "focus-within:focus-ring-field has-aria-invalid:border-destructive";

export interface RangeInputProps {
  readonly id: string;
  readonly range: DateRange;
  readonly labels: readonly [string, string];
  readonly optional: boolean;
  readonly compact: boolean;
  readonly className?: string;
  readonly onEdited: () => void;
}

export function RangeInput({
  id,
  range,
  labels,
  optional,
  compact,
  className,
  onEdited,
}: RangeInputProps): ReactElement {
  const { t } = useTranslation();
  const { control, trigger } = useFormContext();
  const start = useController({ control, name: range.start.name });
  const end = useController({ control, name: range.end.name });
  const message = start.fieldState.error?.message ?? end.fieldState.error?.message;
  const error = `${id}-error`;
  const kind = range.start.type === "datetime" ? "datetime" : "date";
  return (
    <div
      data-slot="form-field"
      data-invalid={start.fieldState.invalid || end.fieldState.invalid || undefined}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      <div className="flex min-w-0 items-baseline gap-2">
        <label htmlFor={`${id}-start`} className="text-xs font-medium text-text-strong">
          {t(($) => $.form.date.range, { start: labels[0], end: labels[1] })}
        </label>
        {optional ? (
          <span className="text-xs text-text-tertiary">{t(($) => $.form.optional)}</span>
        ) : null}
      </div>
      <DateRangeField
        ids={[`${id}-start`, `${id}-end`]}
        labels={labels}
        kind={kind}
        value={{ start: start.field.value, end: end.field.value }}
        min={dateBounds(range.start).min}
        max={dateBounds(range.end).max}
        invalid={[start.fieldState.invalid, end.fieldState.invalid]}
        describedBy={message === undefined ? undefined : error}
        inputRefs={[start.field.ref, end.field.ref]}
        className={cn(FIELD_SURFACE, SURFACE, height(compact))}
        onChange={(from, to) => {
          onEdited();
          start.field.onChange(from);
          end.field.onChange(to);
          if (start.fieldState.isTouched || end.fieldState.isTouched) {
            void trigger([range.start.name, range.end.name]);
          }
        }}
        onBlur={() => {
          start.field.onBlur();
          end.field.onBlur();
          if (start.fieldState.isDirty || end.fieldState.isDirty) {
            void trigger([range.start.name, range.end.name]);
          }
        }}
      />
      {message === undefined ? null : (
        <p id={error} className="text-xs text-destructive-foreground">
          {message}
        </p>
      )}
    </div>
  );
}
