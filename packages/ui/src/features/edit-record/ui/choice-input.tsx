import { cn } from "cn";
import { useMemo } from "react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { offeredOptions, isPagedSource, useSourceOptions } from "@/entities/resource";
import { useFormat } from "@/shared/i18n";
import type { VocabularyItem } from "@/shared/lib";
import { localeItems, usePhoneCountries, timeZoneItems, useElementWidth } from "@/shared/lib";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  RadioGroup,
  RadioGroupItem,
  ToggleGroup,
  ToggleGroupItem,
} from "@/shared/ui/shadcn";
import { FIELD_SURFACE, SearchSelect, SegmentThumb } from "@/shared/ui/data";
import { isCodeField } from "../model/form-sections";
import { height } from "./field-shell";
import { FallbackImage } from "@/shared/ui/media";
import type { FieldInputProps } from "./field-input";
import { NONE, UNSET, namedEmpty, textOf } from "../model/input-values";

const SEGMENTED_MAX = 4;

const INLINE_COLLISION = { side: "flip", align: "shift" } as const;

const POPUP_INSET = 12;

function Choice({
  props,
  items,
  current,
  onPick,
}: {
  readonly props: FieldInputProps;
  readonly items: readonly {
    readonly value: string;
    readonly label: string;
    readonly disabled?: boolean;
    readonly image?: string;
    readonly description?: string;
  }[];
  readonly current: string;
  readonly onPick: (value: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const placeholder = props.field.placeholder ?? t(($) => $.form.choose);
  return (
    <Select
      value={current}
      items={items}
      defaultOpen={props.inline === true}
      onValueChange={(next) => onPick(textOf(next))}
      onOpenChange={(open) => {
        if (!open && props.inline === true) props.onBlur();
      }}
    >
      <SelectTrigger
        id={props.id}
        aria-invalid={props.invalid}
        aria-describedby={props.describedBy}
        onBlur={props.onBlur}
        size={props.compact ? "sm" : "default"}
        className={cn(FIELD_SURFACE, "w-full", height(props.compact))}
      >
        {props.markOf === undefined ? (
          <SelectValue placeholder={placeholder} />
        ) : (
          <SelectValue placeholder={placeholder}>
            {(picked: unknown) => {
              const item = items.find((candidate) => candidate.value === picked);
              return item === undefined ? (
                placeholder
              ) : (
                <span className="flex min-w-0 items-center gap-1.5">
                  {props.markOf?.(item.value)}
                  <span className="truncate">{item.label}</span>
                </span>
              );
            }}
          </SelectValue>
        )}
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={props.inline !== true}
        collisionAvoidance={props.inline === true ? INLINE_COLLISION : undefined}
        collisionPadding={props.inline === true ? POPUP_INSET : undefined}
        align={props.inline === true ? "start" : "center"}
        className={cn(props.inline === true && "max-h-72 w-max min-w-40 max-w-80")}
      >
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} disabled={item.disabled === true}>
            <span className="flex min-w-0 items-center gap-1.5">
              {props.markOf?.(item.value)}
              {item.image === undefined ? null : (
                <FallbackImage
                  src={item.image}
                  alt=""
                  loading="lazy"
                  className="size-6 shrink-0 rounded-xs bg-fill-subtle object-cover"
                />
              )}
              {item.description === undefined ? (
                item.label
              ) : (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{item.label}</span>
                  <span className="truncate text-xs text-text-secondary">{item.description}</span>
                </span>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function EnumInput({
  unset: asked,
  ...props
}: FieldInputProps & { readonly unset?: string }): ReactElement {
  const unset = asked ?? namedEmpty(props.field);
  const values = props.field.enumValues ?? [];
  const items = [
    ...(unset === undefined ? [] : [{ value: UNSET, label: unset }]),
    ...values.map((value) => ({ value: String(value), label: props.enumLabel(value) })),
  ];
  const empty = unset === undefined ? NONE : UNSET;
  const blank =
    props.value === null ||
    props.value === undefined ||
    (props.value === "" && !values.includes(""));
  const current = blank ? empty : String(props.value);
  const pick = (next: string) =>
    props.onChange(values.find((value) => String(value) === next) ?? null);
  const control = props.field.control;
  if (control === "radio" && props.inline !== true) {
    return (
      <RadioGroup
        id={props.id}
        aria-label={props.label}
        aria-invalid={props.invalid}
        aria-describedby={props.describedBy}
        value={current}
        onValueChange={(next) => pick(textOf(next))}
        className="flex flex-wrap gap-x-4 gap-y-2"
      >
        {items.map((item) => (
          <label
            key={item.value}
            className="inline-flex min-h-(--control-h) items-center gap-2 text-sm text-text-strong"
          >
            <RadioGroupItem value={item.value} onBlur={props.onBlur} />
            {item.label}
          </label>
        ))}
      </RadioGroup>
    );
  }
  if (
    control === "select" ||
    props.inline === true ||
    props.choice === "select" ||
    (control !== "segmented" && (values.length > SEGMENTED_MAX || isCodeField(props.field)))
  ) {
    return <Choice props={props} items={items} current={current} onPick={pick} />;
  }
  return (
    <FittingSegments
      fallback={<Choice props={props} items={items} current={current} onPick={pick} />}
    >
      <ToggleGroup
        id={props.id}
        aria-label={props.label}
        aria-invalid={props.invalid}
        aria-describedby={props.describedBy}
        value={current === NONE ? [] : [current]}
        onValueChange={(next) => pick(textOf(next.at(-1)))}
        spacing={0.5}
        className={cn(FIELD_SURFACE, "relative p-0.5")}
      >
        <SegmentThumb className="rounded-sm bg-fill shadow-edge" />
        {items.map((item) => (
          <ToggleGroupItem
            key={item.value}
            value={item.value}
            onBlur={props.onBlur}
            className="relative h-7 rounded-sm px-2.5 text-sm text-text-secondary transition-[background-color,color] duration-fast hover:bg-fill-subtle aria-pressed:bg-transparent aria-pressed:text-text-strong"
          >
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </FittingSegments>
  );
}

function FittingSegments({
  children,
  fallback,
}: {
  readonly children: ReactElement;
  readonly fallback: ReactElement;
}): ReactElement {
  const [box, room] = useElementWidth<HTMLDivElement>();
  const [measure, natural] = useElementWidth<HTMLDivElement>();
  const narrow = natural > 0 && room > 0 && room < natural;
  return (
    <div ref={box} data-slot="segments-fit" className="flex min-w-0 max-w-full">
      {narrow ? (
        fallback
      ) : (
        <div ref={measure} className="flex w-max">
          {children}
        </div>
      )}
    </div>
  );
}

function PagedSourceInput(props: FieldInputProps): ReactElement {
  const { t } = useTranslation();
  const { options, more, pager, search } = useSourceOptions(props.field, props.values);
  const items = useMemo(
    () =>
      offeredOptions(options, [props.value]).map((option) => ({
        value: String(option.value),
        label: option.label,
        hint: option.description ?? "",
        keywords: option.label.toLocaleLowerCase(),
        disabled: option.disabled,
      })),
    [options, props.value],
  );
  const current =
    typeof props.value === "string" || typeof props.value === "number"
      ? String(props.value)
      : undefined;
  return (
    <SearchSelect
      id={props.id}
      items={items}
      value={current}
      compact={props.compact}
      invalid={props.invalid}
      describedBy={props.describedBy}
      searchLabel={t(($) => $.form.search)}
      {...(typeof props.field.placeholder === "string"
        ? { placeholder: props.field.placeholder }
        : {})}
      {...(search === undefined ? {} : { onSearch: search.onTerm })}
      {...(more === undefined ? {} : { more })}
      {...(pager === undefined ? {} : { pager })}
      onChange={(next) =>
        props.onChange(options.find((option) => String(option.value) === next)?.value ?? null)
      }
      onBlur={props.onBlur}
    />
  );
}

export function SourceInput(props: FieldInputProps): ReactElement {
  if (isPagedSource(props.field)) return <PagedSourceInput {...props} />;
  return <OptionsInput {...props} />;
}

function OptionsInput(props: FieldInputProps): ReactElement {
  const { options } = useSourceOptions(props.field, props.values);
  const items = offeredOptions(options, [props.value]).map((option) => ({
    value: String(option.value),
    label: option.label,
    disabled: option.disabled,
    ...(option.image === undefined ? {} : { image: option.image }),
    ...(option.description === undefined ? {} : { description: option.description }),
  }));
  const unset = namedEmpty(props.field);
  const empty = unset === undefined ? NONE : UNSET;
  const named =
    (typeof props.value === "string" || typeof props.value === "number") &&
    (props.value !== "" || items.some((item) => item.value === ""));
  const current = named ? String(props.value) : empty;
  return (
    <Choice
      props={props}
      items={unset === undefined ? items : [{ value: UNSET, label: unset }, ...items]}
      current={current}
      onPick={(next) =>
        props.onChange(options.find((option) => String(option.value) === next)?.value ?? null)
      }
    />
  );
}

const BOOLEANS = [true, false] as const;

export function TriStateInput(props: FieldInputProps): ReactElement {
  const { t } = useTranslation();
  const { field } = props;
  const label = (value: string | number | boolean) =>
    field.enumLabels?.[String(value)] ??
    (value === true ? t(($) => $.cells.yes) : t(($) => $.cells.no));
  return (
    <EnumInput
      {...props}
      field={{ ...field, enumValues: BOOLEANS }}
      enumLabel={label}
      unset={field.enumLabels?.["null"] ?? t(($) => $.cells.any)}
    />
  );
}

export function TimeZoneInput({ props }: { readonly props: FieldInputProps }): ReactElement {
  const format = useFormat();
  const current = textOf(props.value);
  const items = useMemo(
    () => timeZoneItems(format.locale, new Date(), current),
    [format.locale, current],
  );
  return <VocabularyInput props={props} vocabulary="timeZone" items={items} />;
}

export function LocaleInput({ props }: { readonly props: FieldInputProps }): ReactElement {
  const format = useFormat();
  const current = textOf(props.value);
  const regions = usePhoneCountries();
  const items = useMemo(
    () => localeItems(format.locale, regions, current),
    [format.locale, regions, current],
  );
  return <VocabularyInput props={props} vocabulary="locale" items={items} />;
}

function VocabularyInput({
  props,
  vocabulary,
  items,
}: {
  readonly props: FieldInputProps;
  readonly vocabulary: "timeZone" | "locale";
  readonly items: readonly VocabularyItem[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <SearchSelect
      id={props.id}
      items={items}
      value={textOf(props.value)}
      compact={props.compact}
      invalid={props.invalid}
      describedBy={props.describedBy}
      searchLabel={
        vocabulary === "timeZone"
          ? t(($) => $.form.searchTimeZones)
          : t(($) => $.form.searchLocales)
      }
      onChange={(next) => props.onChange(next)}
      onBlur={props.onBlur}
    />
  );
}
