import { cn } from "cn";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, Input } from "@/shared/ui/shadcn";

export interface ChecklistOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly requires?: readonly string[];
}

export interface FieldChecklistProps {
  readonly label: string;
  readonly options: readonly ChecklistOption[];
  readonly value: readonly string[];
  readonly onChange: (value: readonly string[]) => void;
  readonly id?: string;
  readonly included?: string;
  readonly empty?: string;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly onBlur?: () => void;
  readonly className?: string;
}

function withRequired(
  options: readonly ChecklistOption[],
  picked: readonly string[],
): readonly string[] {
  const byValue = new Map(options.map((option) => [option.value, option]));
  const chosen = new Set<string>();
  const add = (value: string): void => {
    if (chosen.has(value)) return;
    chosen.add(value);
    byValue.get(value)?.requires?.forEach(add);
  };
  picked.forEach(add);
  const known = options.map((option) => option.value).filter((value) => chosen.has(value));
  return [...known, ...[...chosen].filter((value) => !byValue.has(value))];
}

function requiredBy(
  options: readonly ChecklistOption[],
  value: readonly string[],
): ReadonlySet<string> {
  const picked = new Set(value);
  return new Set(
    options.filter((option) => picked.has(option.value)).flatMap((option) => option.requires ?? []),
  );
}

function ChecklistItem({
  id: key,
  option,
  checked,
  held,
  onToggle,
  onBlur,
}: {
  readonly id: string;
  readonly option: ChecklistOption;
  readonly checked: boolean;
  readonly held: boolean;
  readonly onToggle: (on: boolean) => void;
  readonly onBlur: (() => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const keyed = option.value.trim().toLowerCase() !== option.label.trim().toLowerCase();
  return (
    <li>
      <label
        htmlFor={key}
        data-slot="field-checklist-option"
        className={cn(
          "flex cursor-pointer items-start gap-2 rounded-sm px-2 py-1.5 text-sm transition-colors duration-instant hover:bg-fill-subtle",
          held && "cursor-default",
        )}
      >
        <Checkbox
          id={key}
          aria-label={option.label}
          aria-describedby={`${key}-about`}
          className="mt-0.5"
          checked={checked}
          disabled={held}
          onCheckedChange={(next) => onToggle(next === true)}
          onBlur={onBlur}
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
            <span className="font-medium text-text-strong">{option.label}</span>
            {keyed ? (
              <code className="text-xs break-all text-text-secondary">{option.value}</code>
            ) : null}
          </span>
          <span id={`${key}-about`} className="text-xs text-pretty text-text-secondary">
            {[option.description, held ? t(($) => $.blocks.fields.requiredBy) : undefined]
              .filter((part) => part !== undefined && part !== "")
              .join(" ")}
          </span>
        </span>
      </label>
    </li>
  );
}

export function FieldChecklist({
  label,
  options,
  value,
  onChange,
  id,
  included,
  empty,
  invalid,
  describedBy,
  onBlur,
  className,
}: FieldChecklistProps): ReactElement {
  const { t } = useTranslation();
  const own = useId();
  const base = id ?? own;
  const [term, setTerm] = useState("");
  const selected = withRequired(options, value);
  const picked = new Set(selected);
  const locked = requiredBy(options, selected);
  const needle = term.trim().toLowerCase();
  const shown =
    needle === ""
      ? options
      : options.filter((option) =>
          [option.label, option.value, option.description ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(needle),
        );
  const count = options.filter((option) => picked.has(option.value)).length;
  const note =
    empty ??
    (included === undefined
      ? t(($) => $.blocks.fields.none)
      : t(($) => $.blocks.fields.onlyIncluded));
  const toggle = (option: ChecklistOption, on: boolean): void =>
    onChange(
      on
        ? withRequired(options, [...selected, option.value])
        : withRequired(
            options,
            selected.filter((item) => item !== option.value),
          ),
    );
  return (
    <div
      id={base}
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      data-slot="field-checklist"
      className={cn("flex min-w-0 flex-col gap-2", className)}
    >
      {included === undefined ? null : (
        <p data-slot="field-checklist-included" className="text-xs text-pretty text-text-secondary">
          {t(($) => $.blocks.fields.included, { fields: included })}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <span role="status" className="text-xs text-text-secondary tabular-nums">
          {included === undefined
            ? t(($) => $.blocks.fields.selected, { count })
            : t(($) => $.blocks.fields.selectedOptional, { count })}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={selected.length === 0}
          onClick={() => onChange([])}
        >
          {t(($) => $.blocks.fields.clear)}
        </Button>
      </div>
      {selected.length === 0 ? (
        <p data-slot="field-checklist-empty" className="text-xs text-text-secondary">
          {note}
        </p>
      ) : null}
      <Input
        type="search"
        value={term}
        aria-label={t(($) => $.blocks.fields.search, { label })}
        placeholder={t(($) => $.blocks.fields.searchHint)}
        onChange={(event) => setTerm(event.target.value)}
        className="h-(--control-h)"
      />
      <div className="max-h-72 overflow-y-auto overscroll-contain rounded-md border border-border p-1">
        {shown.length === 0 ? (
          <div className="flex flex-col items-start gap-2 p-2">
            <p className="text-sm text-text-secondary">{t(($) => $.blocks.fields.noMatch)}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setTerm("")}>
              {t(($) => $.blocks.fields.clearSearch)}
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col">
            {shown.map((option) => (
              <ChecklistItem
                key={option.value}
                id={`${base}-${option.value}`}
                option={option}
                checked={picked.has(option.value)}
                held={locked.has(option.value)}
                onToggle={(on) => toggle(option, on)}
                onBlur={onBlur}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
