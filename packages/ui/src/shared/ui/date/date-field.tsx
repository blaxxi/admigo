import { Calendar03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { Fragment, useRef, useState } from "react";
import type { ReactElement, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { useMediaQuery } from "@/shared/lib/hooks/use-media-query";
import { FIELD_TEXT } from "@/shared/ui/data/field-surface";
import { TimePicker, TimePickerContent, TimePickerInput } from "@/shared/ui/reui/time-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/shadcn/popover";
import { preloadCalendar } from "./calendar";
import {
  currentTime,
  DatePanel,
  DateRangePanel,
  displayValue,
  focusableDay,
  timeOf,
  useTimeLabels,
} from "./date-panel";
import type { DateBounds, DateFacing, DateKind, DateRangeValue } from "./date-panel";

const WIDE_QUERY = "(min-width: 640px)";

function filled(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function useTyping(
  kind: DateKind,
  value: unknown,
  commit: (value: string | null) => void,
  pattern?: string,
) {
  const format = useFormat();
  const entry =
    pattern === undefined || kind !== "date" ? format.entry : format.patternEntry(pattern);
  const { t } = useTranslation();
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const [time, setTime] = useState<string | undefined>(undefined);
  const typed = useRef<string | undefined>(undefined);
  const read = (text: string, at = time): string | null => {
    const trimmed = text.trim();
    if (trimmed === "") return null;
    const parsed =
      kind === "date"
        ? entry.parseDay(trimmed)
        : entry.parseInstant(trimmed, undefined, at ?? currentTime(entry));
    return parsed ?? trimmed;
  };
  const placeholder = entry.placeholder({
    day: t(($) => $.form.date.day),
    month: t(($) => $.form.date.month),
    monthName: t(($) => $.form.date.monthName),
    year: t(($) => $.form.date.year),
  });
  const shown = editing ?? displayValue(kind, value, entry);
  const resolved = editing === undefined ? "" : displayValue(kind, read(editing), entry);
  return {
    shown,
    placeholder,
    hint: editing !== undefined && resolved !== editing.trim() ? resolved : "",
    begin: () => {
      preloadCalendar();
      const at = timeOf(value, entry);
      setTime(at);
      void entry.loadNatural().then(() => {
        if (typed.current !== undefined) commit(read(typed.current, at));
      });
    },
    type: (text: string) => {
      typed.current = text;
      setEditing(text);
      return read(text);
    },
    end: () => {
      typed.current = undefined;
      setEditing(undefined);
    },
  };
}

function TriggerIcon(): ReactElement {
  return <HugeiconsIcon icon={Calendar03Icon} strokeWidth={1.5} className="size-4" />;
}

function ZoneBadge(): ReactElement {
  const { entry } = useFormat();
  return (
    <span data-slot="date-zone" className="shrink-0 text-xs text-text-tertiary tabular-nums">
      {entry.zoneName()}
    </span>
  );
}

export interface DateTextProps {
  readonly id?: string;
  readonly kind: DateKind;
  readonly value: unknown;
  readonly invalid?: boolean;
  readonly label?: string;
  readonly describedBy?: string;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly autoFocus?: boolean;
  readonly pattern?: string | undefined;
  readonly onChange: (value: string | null) => void;
  readonly onOpen?: () => void;
  readonly onEnter?: () => void;
  readonly onBlur?: () => void;
}

export function DateText({
  id,
  kind,
  value,
  invalid = false,
  label,
  describedBy,
  inputRef,
  autoFocus = false,
  pattern,
  onChange,
  onOpen,
  onEnter,
  onBlur,
}: DateTextProps): ReactElement {
  const typing = useTyping(kind, value, onChange, pattern);
  return (
    <>
      <input
        ref={inputRef}
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        aria-label={label}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        aria-keyshortcuts={onOpen === undefined ? undefined : "Alt+ArrowDown"}
        placeholder={typing.placeholder}
        value={typing.shown}
        onFocus={typing.begin}
        onChange={(event) => onChange(typing.type(event.target.value))}
        onBlur={() => {
          typing.end();
          onBlur?.();
        }}
        onKeyDown={(event) => {
          if (event.altKey && event.key === "ArrowDown" && onOpen !== undefined) {
            event.preventDefault();
            onOpen();
          } else if (event.key === "Enter" && onEnter !== undefined) {
            event.preventDefault();
            onEnter();
          }
        }}
        className={cn(FIELD_TEXT, "tabular-nums")}
      />
      {typing.hint === "" ? null : (
        <span
          data-slot="date-hint"
          aria-live="polite"
          className="max-w-32 shrink truncate text-xs text-text-tertiary tabular-nums"
        >
          {typing.hint}
        </span>
      )}
    </>
  );
}

export interface DateFieldProps extends DateBounds {
  readonly id: string;
  readonly kind: DateKind;
  readonly facing?: DateFacing;
  readonly value: unknown;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly defaultOpen?: boolean;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly pattern?: string | undefined;
  readonly onChange: (value: string | null) => void;
  readonly onPick?: (value: string | null) => void;
  readonly onBlur?: () => void;
}

export function DateField({
  id,
  kind,
  facing = "future",
  value,
  min,
  max,
  invalid = false,
  describedBy,
  defaultOpen = false,
  inputRef,
  pattern,
  onChange,
  onPick,
  onBlur,
}: DateFieldProps): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <DateText
        id={id}
        kind={kind}
        value={value}
        invalid={invalid}
        describedBy={describedBy}
        inputRef={inputRef}
        pattern={pattern}
        onChange={onChange}
        onOpen={() => setOpen(true)}
        onBlur={onBlur}
      />
      {kind === "datetime" ? <ZoneBadge /> : null}
      <Popover open={open} onOpenChange={setOpen}>
        <span className="relative -me-0.5 flex size-5 shrink-0 items-center justify-center text-icon transition-colors duration-fast has-[button:hover]:text-text-strong">
          <TriggerIcon />
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={t(($) => $.form.date.open)}
                onPointerEnter={preloadCalendar}
                className="absolute -inset-0.5 cursor-pointer rounded-sm outline-none transition-colors duration-fast focus-visible:focus-ring"
              />
            }
          />
        </span>
        <PopoverContent
          align="end"
          aria-label={t(($) => $.form.date.dialog)}
          initialFocus={focusableDay}
          className="w-auto max-w-[calc(100vw-24px)] gap-0 overflow-hidden p-0"
        >
          <DatePanel
            kind={kind}
            facing={facing}
            value={value}
            min={min}
            max={max}
            onChange={(next, picked) => {
              onChange(next);
              if (!picked) return;
              setOpen(false);
              onPick?.(next);
            }}
          />
        </PopoverContent>
      </Popover>
    </>
  );
}

export interface DateRangeFieldProps extends DateBounds {
  readonly ids: readonly [string, string];
  readonly labels: readonly [string, string];
  readonly kind: DateKind;
  readonly value: DateRangeValue;
  readonly invalid?: readonly [boolean, boolean];
  readonly describedBy?: string;
  readonly className?: string;
  readonly status?: ReactNode;
  readonly inputRefs?: readonly [Ref<HTMLInputElement>, Ref<HTMLInputElement>];
  readonly onChange: (start: string | null, end: string | null) => void;
  readonly onBlur?: () => void;
}

function RangeTimes({
  value,
  labels,
  onChange,
}: {
  readonly value: DateRangeValue;
  readonly labels: readonly [string, string];
  readonly onChange: (index: 0 | 1, time: string) => void;
}): ReactElement {
  const { entry } = useFormat();
  const timeLabels = useTimeLabels();
  const ends = [value.start, value.end] as const;
  return (
    <div data-slot="date-times" className="grid grid-cols-2 gap-2 border-t border-border p-2">
      {ends.map((end, index) => {
        const position: 0 | 1 = index === 0 ? 0 : 1;
        return (
          <TimePicker
            key={labels[position]}
            aria-label={labels[position]}
            value={timeOf(end, entry) ?? null}
            hourCycle={entry.hourCycle}
            disabled={timeOf(end, entry) === undefined}
            i18n={timeLabels}
            onValueChange={(next) => {
              if (next !== null) onChange(position, next);
            }}
          >
            <TimePickerInput className="h-(--control-h)" />
            <TimePickerContent />
          </TimePicker>
        );
      })}
    </div>
  );
}

export function DateRangeField({
  ids,
  labels,
  kind,
  value,
  min,
  max,
  invalid = [false, false],
  describedBy,
  className,
  status,
  inputRefs,
  onChange,
  onBlur,
}: DateRangeFieldProps): ReactElement {
  const { t } = useTranslation();
  const { entry } = useFormat();
  const [open, setOpen] = useState(false);
  const wide = useMediaQuery(WIDE_QUERY);
  const pair = (): (string | null)[] => [filled(value.start), filled(value.end)];
  const start = useTyping(kind, value.start, (typed) => onChange(typed, filled(value.end)));
  const end = useTyping(kind, value.end, (typed) => onChange(filled(value.start), typed));
  const ends = [start, end] as const;
  const retime = (index: 0 | 1, time: string) => {
    const next = pair();
    const target = next[index];
    if (target === null || target === undefined) return;
    next[index] = entry.joinInstant(entry.splitInstant(target).day, time);
    onChange(next[0] ?? null, next[1] ?? null);
  };
  return (
    <div className="@container/range min-w-0">
      <div
        data-slot="date-range"
        className={cn(
          "flex min-w-0 items-center gap-1.5",
          kind === "datetime" && "@max-[28rem]/range:flex-col @max-[28rem]/range:items-stretch",
        )}
      >
        {ends.map((typing, index) => (
          <Fragment key={ids[index]}>
            {index === 1 ? (
              <span
                aria-hidden
                className={cn(
                  "text-text-tertiary",
                  kind === "datetime" && "@max-[28rem]/range:hidden",
                )}
              >
                –
              </span>
            ) : null}
            <span
              data-slot="date-range-end"
              className={cn(
                "flex min-w-0 flex-1 items-center gap-1.5 px-2",
                kind === "datetime" && "@max-[28rem]/range:flex-none",
                className,
              )}
            >
              <input
                ref={inputRefs?.[index]}
                id={ids[index]}
                type="text"
                autoComplete="off"
                spellCheck={false}
                aria-label={labels[index]}
                aria-invalid={invalid[index]}
                aria-describedby={describedBy}
                placeholder={typing.placeholder}
                value={typing.shown}
                onFocus={typing.begin}
                onChange={(event) => {
                  const next = pair();
                  next[index] = typing.type(event.target.value);
                  onChange(next[0] ?? null, next[1] ?? null);
                }}
                onBlur={() => {
                  typing.end();
                  onBlur?.();
                }}
                className={cn(FIELD_TEXT, "tabular-nums")}
              />
              {index === 1 ? (
                <>
                  {status}
                  {kind === "datetime" ? <ZoneBadge /> : null}
                  <Popover open={open} onOpenChange={setOpen}>
                    <span className="relative -me-0.5 flex size-5 shrink-0 items-center justify-center text-icon transition-colors duration-fast has-[button:hover]:text-text-strong">
                      <TriggerIcon />
                      <PopoverTrigger
                        render={
                          <button
                            type="button"
                            aria-label={t(($) => $.form.date.openRange)}
                            onPointerEnter={preloadCalendar}
                            className="absolute -inset-0.5 cursor-pointer rounded-sm outline-none transition-colors duration-fast focus-visible:focus-ring"
                          />
                        }
                      />
                    </span>
                    <PopoverContent
                      align="end"
                      aria-label={t(($) => $.form.date.range, { start: labels[0], end: labels[1] })}
                      initialFocus={focusableDay}
                      className="w-auto max-w-[calc(100vw-24px)] gap-0 overflow-hidden p-0"
                    >
                      <DateRangePanel
                        kind={kind}
                        value={value}
                        min={min}
                        max={max}
                        months={wide ? 2 : 1}
                        times={
                          kind === "datetime" ? (
                            <RangeTimes value={value} labels={labels} onChange={retime} />
                          ) : undefined
                        }
                        onChange={onChange}
                      />
                    </PopoverContent>
                  </Popover>
                </>
              ) : null}
            </span>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
