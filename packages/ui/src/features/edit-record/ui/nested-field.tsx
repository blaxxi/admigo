import type { FieldDef } from "@admigo/core";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { get } from "es-toolkit/compat";
import { Controller, useFormContext, useFormState, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { schemaLabel } from "@/shared/i18n";
import { fieldSize, marksOptional } from "../model/form-sections";
import { useFormScope } from "../model/form-scope";
import { holds, shows } from "@/entities/resource";
import { isNested, isRepeatable } from "../model/form-values";
import { FieldRow } from "./field-row";
import { hasPreselect, Preselect } from "./preselect";
import { RepeaterField } from "./repeater-field";

export interface NestedFieldProps {
  readonly id: string;
  readonly name: string;
  readonly field: FieldDef;
  readonly label: string;
  readonly resource?: string;
  readonly compact: boolean;
  readonly optionalMark?: boolean;
  readonly echo?: boolean;
  readonly className?: string;
  readonly enumLabel: (field: FieldDef, value: string | number | boolean) => string;
  readonly onChange: () => void;
}

const MANAGED = /^(id|uuid|(created|updated|modified)(_?(at|on))?)$/i;

export function editablePart(part: FieldDef): boolean {
  return !part.readOnly && !MANAGED.test(part.name);
}

export function startsItem(part: FieldDef): boolean {
  return editablePart(part) || part.default !== undefined;
}

export function itemOf(value: unknown): Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

export function ItemParts({
  path,
  parts,
  render,
}: {
  readonly path: string;
  readonly parts: readonly FieldDef[];
  readonly render: (part: FieldDef) => ReactNode;
}): ReactNode {
  const item = itemOf(useWatch({ name: path }));
  return parts
    .filter((part) => shows(part, item))
    .map((part) =>
      holds(part.disabledWhen, item) ? (
        <fieldset key={part.name} disabled data-slot="field-disabled" className="contents">
          {render(part)}
        </fieldset>
      ) : (
        render(part)
      ),
    );
}

export function readsScope(part: FieldDef): boolean {
  const kind = part.options?.kind;
  return kind !== undefined && kind !== "static";
}

export function partLabel(part: FieldDef): string {
  return part.surfaces?.form?.label ?? schemaLabel(part.label);
}

function errorText(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const message: unknown = Reflect.get(error, "message");
  return typeof message === "string" ? message : undefined;
}

function Caption({
  id,
  field,
  label,
  optionalMark,
  echo,
}: {
  readonly id: string;
  readonly field: FieldDef;
  readonly label: string;
  readonly optionalMark: boolean;
  readonly echo: boolean;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className={cn("flex min-w-0 items-baseline gap-2", echo && "contents")}>
      <span id={id} className={cn("text-xs font-medium text-text-strong", echo && "sr-only")}>
        {label}
      </span>
      {optionalMark && marksOptional(field) ? (
        <span className={cn("text-xs text-text-tertiary", echo && "sr-only")}>
          {t(($) => $.form.optional)}
        </span>
      ) : null}
    </div>
  );
}

function OwnError({ name }: { readonly name: string }): ReactElement | null {
  const { errors } = useFormState({ name, exact: true });
  const message = errorText(get(errors, name));
  return message === undefined ? null : (
    <p className="text-xs text-destructive-foreground">{message}</p>
  );
}

export function NestedField({
  id,
  name,
  field,
  label,
  resource,
  compact,
  optionalMark = true,
  echo = false,
  className,
  enumLabel,
  onChange,
}: NestedFieldProps): ReactElement {
  const { control } = useFormContext();
  const scope = useFormScope();
  if (isNested(field)) {
    const parts = (field.fields ?? []).filter(editablePart);
    return (
      <div
        role="group"
        aria-labelledby={id}
        data-slot="form-group"
        data-field={name}
        className={cn("flex min-w-0 flex-col gap-3", className)}
      >
        <Caption id={id} field={field} label={label} optionalMark={optionalMark} echo={echo} />
        <div className="flex min-w-0 flex-col gap-4">
          <ItemParts
            path={name}
            parts={parts}
            render={(part) => (
              <NestedField
                key={part.name}
                id={`${id}-${part.name}`}
                name={`${name}.${part.name}`}
                field={part}
                label={partLabel(part)}
                resource={resource}
                compact={compact}
                optionalMark={optionalMark}
                className={!compact && fieldSize(part) === "short" ? "max-w-60" : undefined}
                enumLabel={enumLabel}
                onChange={onChange}
              />
            )}
          />
        </div>
        <OwnError name={name} />
      </div>
    );
  }
  if (isRepeatable(field)) {
    return (
      <div
        data-slot="form-field"
        data-field={name}
        className={cn("flex min-w-0 flex-col gap-1.5", className)}
      >
        <Caption id={id} field={field} label={label} optionalMark={optionalMark} echo={echo} />
        <RepeaterField
          id={id}
          name={name}
          field={field}
          label={label}
          resource={resource}
          compact={compact}
          enumLabel={enumLabel}
          onChange={onChange}
        />
        <OwnError name={name} />
      </div>
    );
  }
  return (
    <>
      {hasPreselect(field) ? (
        <Preselect field={field} name={name} values={readsScope(field) ? scope : undefined} />
      ) : null}
      <Controller
        control={control}
        name={name}
        render={({ field: input, fieldState }) => (
          <FieldRow
            id={id}
            field={field}
            label={label}
            value={input.value}
            echo={echo}
            optionalMark={optionalMark}
            className={className}
            compact={compact}
            invalid={fieldState.invalid}
            error={fieldState.error?.message}
            resource={resource}
            values={readsScope(field) ? scope : undefined}
            enumLabel={(option) => enumLabel(field, option)}
            onChange={(next) => {
              input.onChange(next);
              onChange();
            }}
            onBlur={input.onBlur}
          />
        )}
      />
    </>
  );
}
