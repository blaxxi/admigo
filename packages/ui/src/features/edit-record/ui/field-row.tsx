import type { FieldDef, Query } from "@admigo/core";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useTranslation } from "react-i18next";
import { Hint, useInRow } from "@/shared/ui/blocks";
import { marksOptional } from "../model/form-sections";
import { FieldInput } from "./field-input";
import { safeHref } from "@/shared/lib";
import { useFormat } from "@/shared/i18n";

export interface FieldRowProps {
  readonly id: string;
  readonly field: FieldDef;
  readonly label: string;
  readonly value: unknown;
  readonly error: string | undefined;
  readonly invalid: boolean;
  readonly compact: boolean;
  readonly className?: string;
  readonly echo?: boolean;
  readonly optionalMark?: boolean;
  readonly icon?: boolean;
  readonly labelHidden?: boolean;
  readonly status?: ReactNode;
  readonly note?: ReactNode;
  readonly issues?: Readonly<Record<string, string>>;
  readonly values?: Readonly<Record<string, unknown>>;
  readonly initial?: unknown;
  readonly recordId?: string | number;
  readonly resource?: string;
  readonly filters?: Query["filters"];
  readonly enumLabel: (value: string | number | boolean) => string;
  readonly onChange: (value: unknown) => void;
  readonly onBlur: () => void;
}

const NEAR_LIMIT = 0.8;
const BOOLEAN_ROW =
  "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 *:col-start-2 *:first:row-start-1 [&>[data-slot=switch]]:col-start-1 [&>[data-slot=switch]]:row-start-1 [&>[data-slot=checkbox]]:col-start-1 [&>[data-slot=checkbox]]:row-start-1";

function Control({
  boxed,
  children,
}: {
  readonly boxed: boolean;
  readonly children: ReactElement;
}): ReactElement {
  return boxed ? <div className="flex h-(--control-h) items-center">{children}</div> : children;
}

function characterCount(field: FieldDef, value: unknown) {
  const limit = field.constraints?.maxLength;
  const prose = field.type === "text" || field.format === "multiline";
  const fixed = field.constraints?.minLength === limit;
  const counted =
    limit !== undefined &&
    field.enumValues === undefined &&
    (typeof value === "string" || ((value === undefined || value === null) && prose));
  const length = typeof value === "string" ? value.trim().length : 0;
  const near = counted && !fixed && (prose || length >= limit * NEAR_LIMIT);
  const hinted = counted && field.description?.includes(COUNT_SLOT) === true;
  return { limit, counted, length, near, hinted };
}

export function FieldRow({
  id,
  field,
  label,
  value,
  error,
  invalid,
  compact,
  className,
  echo = false,
  optionalMark = true,
  icon = true,
  labelHidden = false,
  status,
  note,
  issues,
  values,
  initial,
  recordId,
  resource,
  filters,
  enumLabel,
  onChange,
  onBlur,
}: FieldRowProps): ReactElement {
  const { t } = useTranslation();
  const format = useFormat();
  const row = useInRow();
  const switched = field.type === "boolean" && !row;
  const { limit, counted, length, near, hinted } = characterCount(field, value);
  const helped =
    error === undefined && (field.description !== undefined || field.helpLink !== undefined);
  const describedBy = [
    error === undefined ? undefined : `${id}-error`,
    helped ? `${id}-help` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" ");
  return (
    <div
      data-slot="form-field"
      data-field={field.name}
      data-invalid={invalid || undefined}
      className={cn(
        "group/field relative min-w-0 gap-1.5",
        switched ? BOOLEAN_ROW : cn("flex flex-col", className),
      )}
    >
      <div
        className={cn(
          "flex min-w-0 gap-2",
          row ? "h-4 items-center" : "items-baseline",
          echo && "contents",
        )}
      >
        <label
          htmlFor={id}
          data-slot="field-label"
          className={cn("text-xs font-medium text-text-strong", (echo || labelHidden) && "sr-only")}
        >
          {label}
        </label>
        {row &&
        field.description !== undefined &&
        field.helpLink === undefined &&
        !echo &&
        !labelHidden ? (
          <Hint content={field.description}>
            <HugeiconsIcon
              icon={InformationCircleIcon}
              role="img"
              aria-label={t(($) => $.form.about, { field: label })}
              className="size-3.5 text-text-tertiary"
            />
          </Hint>
        ) : null}
        {optionalMark && !labelHidden && marksOptional(field) ? (
          <span className={cn("text-xs text-text-tertiary", echo && "sr-only")}>
            {t(($) => $.form.optional)}
          </span>
        ) : null}
        {!counted || hinted ? null : (
          <span
            data-slot="field-count"
            className={cn(
              "ms-auto text-xs text-text-tertiary tabular-nums",
              !near && "invisible group-focus-within/field:visible",
              echo && "absolute end-0 top-full mt-0.5",
            )}
          >
            {t(($) => $.form.characters, { count: length, limit })}
          </span>
        )}
      </div>
      <Control boxed={row && field.type === "boolean"}>
        <FieldInput
          id={id}
          field={field}
          value={value}
          compact={compact}
          invalid={invalid}
          describedBy={describedBy === "" ? undefined : describedBy}
          status={status}
          label={label}
          icon={icon}
          issues={issues}
          values={values}
          initial={initial}
          recordId={recordId}
          resource={resource}
          filters={filters}
          enumLabel={enumLabel}
          onChange={onChange}
          onBlur={onBlur}
        />
      </Control>
      {!helped ? null : (
        <p
          id={`${id}-help`}
          className={cn(
            "text-xs text-text-secondary",
            (echo || (row && field.helpLink === undefined)) && "sr-only",
          )}
        >
          <HelpText
            description={
              hinted && limit !== undefined
                ? counter(field.description ?? "", format.number(length), format.number(limit))
                : field.description
            }
            link={field.helpLink}
          />
        </p>
      )}
      {note}
      {error === undefined ? null : (
        <p
          id={`${id}-error`}
          className="text-xs text-destructive-foreground transition-[opacity,translate] duration-fast starting:-translate-y-1 starting:opacity-0 motion-reduce:starting:translate-y-0"
        >
          {error}
        </p>
      )}
    </div>
  );
}

const LINK_SLOT = "{helpLink}";
const COUNT_SLOT = "{count}";
const LIMIT_SLOT = "{limit}";

function counter(description: string, count: string, limit: string): string {
  return description.replaceAll(COUNT_SLOT, count).replaceAll(LIMIT_SLOT, limit);
}

function HelpText({
  description,
  link,
}: {
  readonly description: string | undefined;
  readonly link: FieldDef["helpLink"];
}): ReactElement {
  const href = link === undefined ? undefined : safeHref(link.href);
  const anchor =
    link === undefined ? null : href === undefined ? (
      <span data-slot="field-help-link">{link.label}</span>
    ) : (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        data-slot="field-help-link"
        className="rounded-xs font-medium text-text-strong underline decoration-border-strong underline-offset-3 outline-none transition-colors duration-instant hover:decoration-text-strong focus-visible:focus-ring"
      >
        {link.label}
      </a>
    );
  const at = description?.indexOf(LINK_SLOT) ?? -1;
  if (description !== undefined && at >= 0)
    return (
      <>
        {description.slice(0, at)}
        {anchor}
        {description.slice(at + LINK_SLOT.length)}
      </>
    );
  return (
    <>
      {description}
      {description === undefined || anchor === null ? null : " "}
      {anchor}
    </>
  );
}
