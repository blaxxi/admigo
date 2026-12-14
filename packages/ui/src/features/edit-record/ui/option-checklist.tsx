import { isRecord } from "@admigo/core/primitives";
import { Alert02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { useState } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useFormat } from "@/shared/i18n";
import { Button, Checkbox, Input } from "@/shared/ui/shadcn";
import { fillTemplate } from "@admigo/core";
import {
  SUBJECT,
  unavailableLabel,
  itemOf,
  itemKey,
  offeredOptions,
  itemFields,
  useSourceOptions,
} from "@/entities/resource";
import type { SourceOption } from "@/entities/resource";
import type { FieldInputProps } from "./field-input";
import { FallbackImage } from "@/shared/ui/media";
import { PageTurner } from "@/shared/ui/data";

const FILTER_FROM = 9;
const LONG_LABEL = 32;

function picked(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

interface OptionItemProps {
  readonly option: SourceOption;
  readonly detail: string;
  readonly checked: boolean;
  readonly lines: boolean;
  readonly rich: boolean;
  readonly onToggle: (on: boolean) => void;
  readonly onBlur: FieldInputProps["onBlur"];
}

function OptionItem({
  option,
  detail,
  checked,
  lines,
  rich,
  onToggle,
  onBlur,
}: OptionItemProps): ReactElement {
  return (
    <li className="min-w-0">
      <label
        data-slot="option-check"
        className={cn(
          "flex min-h-7 cursor-pointer gap-2 rounded-sm px-1 text-sm text-text transition-colors duration-instant hover:bg-fill-subtle",
          lines ? "items-start py-1 [&>[data-slot=checkbox]]:mt-0.5" : "items-center",
          rich && "py-1",
          option.disabled && "cursor-not-allowed text-text-tertiary",
        )}
      >
        <Checkbox
          checked={checked}
          disabled={option.disabled}
          aria-describedby={option.description === undefined ? undefined : detail}
          onCheckedChange={(next) => onToggle(next === true)}
          onBlur={onBlur}
        />
        {option.image === undefined ? null : (
          <FallbackImage
            src={option.image}
            alt=""
            loading="lazy"
            className="size-8 shrink-0 rounded-sm bg-fill-subtle object-cover"
          />
        )}
        <span className="flex min-w-0 flex-col">
          <span
            data-slot="option-label"
            title={lines ? undefined : option.label}
            className={lines ? "break-words" : "truncate"}
          >
            {option.label}
          </span>
          {option.description === undefined ? null : (
            <span id={detail} aria-hidden className="truncate text-xs text-text-secondary">
              {option.description}
            </span>
          )}
        </span>
      </label>
    </li>
  );
}

type UnavailableCopy = NonNullable<FieldInputProps["field"]["picker"]>["unavailable"];

function Unavailable({
  gone,
  copy,
  nameOf,
  onRemove,
}: {
  readonly gone: readonly (string | number)[];
  readonly copy: UnavailableCopy;
  readonly nameOf: (value: string | number) => string;
  readonly onRemove: (value: string | number) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <ul data-slot="option-unavailable" className="flex flex-col gap-1">
      {gone.map((value) => {
        const named = nameOf(value);
        const remove = () => onRemove(value);
        return (
          <li
            key={String(value)}
            className="flex min-w-0 items-start gap-2 text-sm text-warning-foreground"
          >
            <HugeiconsIcon
              icon={Alert02Icon}
              strokeWidth={1.5}
              className="mt-0.5 size-4 shrink-0"
            />
            <span className="min-w-0 flex-1">
              {(copy?.text === undefined
                ? undefined
                : fillTemplate(copy.text, { label: named, value })) ??
                t(($) => $.form.checklist.unavailable, { value: named })}
            </span>
            {copy?.remove === undefined ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t(($) => $.form.removeItem, { item: named })}
                className="text-icon transition-colors duration-instant hover:text-destructive-foreground"
                onClick={remove}
              >
                <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
              </Button>
            ) : (
              <Button type="button" variant="outline" size="sm" onClick={remove}>
                {copy.remove}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function OptionChecklist(props: FieldInputProps): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const {
    options: loaded,
    loading,
    more,
    pager,
    search,
    partial,
  } = useSourceOptions(props.field, props.values);
  const [own, setOwn] = useState("");
  const term = search?.term ?? own;
  const setTerm = search?.onTerm ?? setOwn;
  const label = props.label ?? props.field.label;
  const current = picked(props.value);
  const fields = itemFields(props.field);
  const keyOf = (item: unknown) =>
    fields !== undefined && isRecord(item) ? itemKey(itemOf(item, fields)) : String(item);
  const options = offeredOptions(loaded, current.map(keyOf));
  const stored = (option: SourceOption) => option.item ?? option.value;
  const has = (value: string | number) => current.some((item) => keyOf(item) === String(value));
  const needle = search === undefined ? term.trim().toLocaleLowerCase(format.locale) : "";
  const shown =
    needle === ""
      ? options
      : options.filter((option) => option.label.toLocaleLowerCase(format.locale).includes(needle));
  const toggle = (option: SourceOption, on: boolean) =>
    props.onChange(
      on
        ? [...current, stored(option)]
        : current.filter((item) => keyOf(item) !== String(option.value)),
    );
  const open = options.filter((option) => !option.disabled);
  const rich = options.some(
    (option) => option.image !== undefined || option.description !== undefined,
  );
  const lines = options.some((option) => option.label.length > LONG_LABEL);
  const copy = props.field.picker?.unavailable;
  const gone =
    loading || partial === true || search !== undefined || fields !== undefined
      ? []
      : current.filter(
          (item): item is string | number =>
            (typeof item === "string" || typeof item === "number") &&
            !options.some((option) => String(option.value) === String(item)),
        );
  return (
    <div
      id={props.id}
      role="group"
      aria-label={label}
      aria-describedby={props.describedBy}
      aria-invalid={props.invalid}
      data-slot="option-checklist"
      className="flex min-w-0 flex-col gap-2"
    >
      {options.length < FILTER_FROM && search === undefined ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="search"
            value={term}
            aria-label={t(($) => $.form.checklist.filter, { field: label })}
            placeholder={t(($) => $.form.checklist.filter, { field: label })}
            onChange={(event) => setTerm(event.target.value)}
            className="h-(--control-h) min-w-40 flex-1"
          />
          <span className="shrink-0 text-xs text-text-secondary tabular-nums">
            {partial === true || search !== undefined
              ? t(($) => $.form.checklist.selectedSome, { selected: current.length })
              : t(($) => $.form.checklist.selected, {
                  selected: current.length,
                  count: options.length,
                })}
          </span>
          {partial === true || search !== undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => props.onChange(open.map(stored))}
            >
              {t(($) => $.form.pick.selectAll)}
            </Button>
          )}
          <Button type="button" variant="ghost" size="sm" onClick={() => props.onChange([])}>
            {t(($) => $.form.pick.clear)}
          </Button>
        </div>
      )}
      {shown.length === 0 ? (
        <p className="text-sm text-text-secondary">
          {options.length === 0 ? t(($) => $.form.checklist.empty) : t(($) => $.form.pick.empty)}
        </p>
      ) : (
        <ul
          className={cn(
            "grid max-h-60 gap-x-3 gap-y-0.5 overflow-y-auto",
            lines
              ? "max-h-80 grid-cols-1"
              : rich
                ? "max-h-80 grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-y-1"
                : "grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]",
            lines && rich && "gap-y-1",
          )}
        >
          {shown.map((option, index) => (
            <OptionItem
              key={String(option.value)}
              option={option}
              detail={`${props.id}-${String(index)}-detail`}
              checked={has(option.value)}
              lines={lines}
              rich={rich}
              onToggle={(on) => toggle(option, on)}
              onBlur={props.onBlur}
            />
          ))}
        </ul>
      )}
      {pager === undefined ? null : <PageTurner {...pager} slot="option-checklist-pager" />}
      {more === undefined ? null : (
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={more}>
          {t(($) => $.form.moreOptions)}
        </Button>
      )}
      {gone.length === 0 ? null : (
        <Unavailable
          gone={gone}
          copy={copy}
          nameOf={(value) => unavailableLabel(props.field.picker, props.values?.[SUBJECT], value)}
          onRemove={(value) =>
            props.onChange(current.filter((item) => String(item) !== String(value)))
          }
        />
      )}
    </div>
  );
}
