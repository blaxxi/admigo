import type { FieldDef, Id } from "@admigo/core";
import { Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Fragment } from "react";
import type { ReactElement, ReactNode } from "react";
import { Controller } from "react-hook-form";
import type { UseFormReturn } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { described, holds, shows } from "@/entities/resource";
import { Spinner } from "@/shared/ui/shadcn";
import type { DateRange } from "../model/date-ranges";
import type { Branches } from "../model/form-branches";
import { fieldSize, marksOptional } from "../model/form-sections";
import type { FieldSize, FormSection } from "../model/form-sections";
import { isNested, isRepeatable } from "../model/form-values";
import type { OneOf } from "../model/use-one-of";
import type { Check, ServerChecks } from "../model/use-server-checks";
import { FieldAssist } from "./field-assist";
import { FieldRow } from "./field-row";
import { NestedField } from "./nested-field";
import { RangeInput } from "./range-input";

type Values = Record<string, unknown>;

export type FormLayout = "page" | "sheet" | "dialog" | "row" | "cells";

export const WIDTHS: Readonly<Record<FieldSize, string | undefined>> = {
  entries: "@min-[35rem]/form:max-w-180",
  full: "@min-[35rem]/form:max-w-120",
  wide: "@min-[35rem]/form:max-w-120",
  medium: "@min-[35rem]/form:max-w-105",
  short: "@min-[35rem]/form:max-w-60",
};
const ROW_WIDTHS: Readonly<Record<FieldSize, string>> = {
  entries: "flex-[1_1_18rem]",
  full: "flex-[1_1_16rem]",
  wide: "flex-[1_1_16rem]",
  medium: "flex-[0_1_12rem]",
  short: "flex-[0_1_8rem]",
};
const ERROR_KEYS: ReadonlySet<string> = new Set(["type", "message", "ref", "types", "root"]);

export interface FieldEngine {
  readonly base: string;
  readonly methods: UseFormReturn<Values, Branches>;
  readonly names: readonly string[];
  readonly layout: FormLayout;
  readonly optionalMarks: boolean;
  readonly fieldLabel: (field: FieldDef) => string;
  readonly enumLabel: (field: FieldDef, value: string | number | boolean) => string;
  readonly context: Readonly<Values>;
  readonly siblings: Readonly<Values>;
  readonly worked: Readonly<Values> | undefined;
  readonly record: Readonly<Values> | undefined;
  readonly ownId: Id | undefined;
  readonly resource: string | undefined;
  readonly ranges: readonly DateRange[];
  readonly oneOf: OneOf;
  readonly server: ServerChecks;
}

export interface FieldRenderer {
  readonly field: (field: FieldDef, echo?: boolean) => ReactElement | null;
  readonly rows: (section: FormSection, echo?: (field: FieldDef) => boolean) => ReactNode;
}

function widthOf(size: FieldSize, layout: FormLayout): string | undefined {
  if (layout === "cells") return undefined;
  if (layout === "row") return ROW_WIDTHS[size];
  return layout === "page" ? WIDTHS[size] : undefined;
}

function nestedIssues(error: unknown, prefix = ""): Readonly<Record<string, string>> {
  if (typeof error !== "object" || error === null) return {};
  const issues: Record<string, string> = {};
  for (const entry of Object.entries(error)) {
    const [key, child]: [string, unknown] = entry;
    if (ERROR_KEYS.has(key) || typeof child !== "object" || child === null) continue;
    const path = `${prefix}${key}`;
    const message: unknown = Reflect.get(child, "message");
    if (typeof message === "string") issues[path] = message;
    Object.assign(issues, nestedIssues(child, `${path}.`));
  }
  return issues;
}

function CheckMark({ state }: { readonly state: Check | undefined }): ReactElement | null {
  const { t } = useTranslation();
  if (state === "checking")
    return <Spinner aria-label={t(($) => $.form.checking)} className="size-3.5 text-icon" />;
  if (state === "ok") {
    return (
      <HugeiconsIcon
        icon={Tick02Icon}
        strokeWidth={1.5}
        aria-label={t(($) => $.form.checked)}
        className="size-3.5 text-success-foreground"
      />
    );
  }
  return null;
}

function ControlledField({
  engine,
  field,
  id,
  echo,
}: {
  readonly engine: FieldEngine;
  readonly field: FieldDef;
  readonly id: string;
  readonly echo: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { methods, server, record, ownId, layout } = engine;
  return (
    <Controller
      control={methods.control}
      name={field.name}
      render={({ field: control, fieldState }) => {
        const check = server.checks[field.name];
        const change = (next: unknown) => {
          server.mark(field.name, undefined);
          control.onChange(next);
        };
        return (
          <FieldRow
            id={id}
            field={described(field, engine.context, engine.worked)}
            label={engine.fieldLabel(field)}
            value={control.value}
            echo={echo}
            optionalMark={engine.optionalMarks}
            className={widthOf(fieldSize(field), layout)}
            compact={layout !== "page"}
            invalid={fieldState.invalid}
            error={
              fieldState.error?.message ??
              (field.type === "list" ? Object.values(nestedIssues(fieldState.error))[0] : undefined)
            }
            status={<CheckMark state={check} />}
            note={
              <>
                <FieldAssist
                  field={field}
                  record={record}
                  value={control.value}
                  onChange={change}
                  onFill={(filled) => {
                    for (const [name, next] of Object.entries(filled))
                      if (engine.names.includes(name))
                        methods.setValue(name, next, { shouldDirty: true, shouldValidate: true });
                  }}
                />
                {check === "uncheckable" ? (
                  <p className="text-xs text-text-secondary">{t(($) => $.form.uncheckable)}</p>
                ) : null}
              </>
            }
            issues={nestedIssues(fieldState.error)}
            values={engine.siblings}
            {...(ownId === undefined ? {} : { recordId: ownId })}
            initial={field.type === "translatable" ? record?.[field.name] : undefined}
            resource={engine.resource}
            enumLabel={(option) => engine.enumLabel(field, option)}
            onChange={change}
            onBlur={() => {
              control.onBlur();
              if (fieldState.isDirty) void methods.trigger(field.name);
              void server.check(field);
              if (fieldState.isDirty) void server.save(field);
            }}
          />
        );
      }}
    />
  );
}

function OneOfChooser({
  engine,
  index,
}: {
  readonly engine: FieldEngine;
  readonly index: number;
}): ReactElement | null {
  const { groups, choices, choose } = engine.oneOf;
  const group = groups[index];
  if (group === undefined) return null;
  const id = `${engine.base}-choice-${String(index)}`;
  const choice: FieldDef = {
    name: id,
    type: "enum",
    label: group.label,
    nullable: false,
    readOnly: false,
    required: true,
    enumValues: group.options.map((option) => option.label),
    ...(group.control === undefined ? {} : { control: group.control }),
  };
  return (
    <FieldRow
      id={id}
      field={choice}
      label={group.label}
      value={group.options[choices[index] ?? 0]?.label}
      error={undefined}
      invalid={false}
      compact={engine.layout !== "page"}
      optionalMark={false}
      enumLabel={(value) => String(value)}
      onChange={(next) =>
        choose(
          engine.methods,
          index,
          group.options.findIndex((option) => option.label === next),
        )
      }
      onBlur={() => undefined}
    />
  );
}

function shownField(engine: FieldEngine, field: FieldDef, echo: boolean): ReactElement | null {
  const { base, layout, ranges, server } = engine;
  const id = `${base}-${field.name}`;
  if (ranges.some((range) => range.end.name === field.name)) return null;
  const range = ranges.find((candidate) => candidate.start === field);
  if (range !== undefined) {
    return (
      <RangeInput
        key={field.name}
        id={id}
        className={
          layout === "page" || layout === "row"
            ? WIDTHS[field.type === "datetime" ? "wide" : "medium"]
            : undefined
        }
        range={range}
        labels={[engine.fieldLabel(range.start), engine.fieldLabel(range.end)]}
        optional={engine.optionalMarks && marksOptional(range.start) && marksOptional(range.end)}
        compact={layout !== "page"}
        onEdited={() => {
          server.mark(range.start.name, undefined);
          server.mark(range.end.name, undefined);
        }}
      />
    );
  }
  if (isRepeatable(field) || isNested(field)) {
    return (
      <NestedField
        key={field.name}
        id={id}
        name={field.name}
        field={field}
        label={engine.fieldLabel(field)}
        resource={engine.resource}
        compact={layout !== "page"}
        optionalMark={engine.optionalMarks}
        echo={echo}
        className={widthOf(fieldSize(field), layout)}
        enumLabel={engine.enumLabel}
        onChange={() => server.mark(field.name, undefined)}
      />
    );
  }
  return <ControlledField key={field.name} engine={engine} field={field} id={id} echo={echo} />;
}

function ownField(engine: FieldEngine, field: FieldDef, echo: boolean): ReactElement | null {
  if (!shows(field, engine.context)) return null;
  const rendered = shownField(engine, field, echo);
  if (rendered === null || !holds(field.disabledWhen, engine.context)) return rendered;
  return (
    <fieldset key={field.name} disabled data-slot="field-disabled" className="contents">
      {rendered}
    </fieldset>
  );
}

export function fieldRenderer(engine: FieldEngine): FieldRenderer {
  const field = (def: FieldDef, echo = false): ReactElement | null => {
    const anchored = engine.oneOf.anchors.get(def.name);
    const own = engine.oneOf.branched.hidden.has(def.name) ? null : ownField(engine, def, echo);
    if (anchored === undefined) return own;
    return (
      <Fragment key={def.name}>
        <OneOfChooser engine={engine} index={anchored} />
        {own}
      </Fragment>
    );
  };
  const rows = (section: FormSection, echo: (field: FieldDef) => boolean = () => false) =>
    section.rows.map((row) => {
      const [only, ...rest] = row;
      if (only !== undefined && rest.length === 0) return field(only, echo(only));
      return (
        <div
          key={row.map((def) => def.name).join(" ")}
          data-slot="form-pair"
          className="grid min-w-0 items-start gap-4 sm:auto-cols-fr sm:grid-flow-col"
        >
          {row.map((def) => field(def, echo(def)))}
        </div>
      );
    });
  return { field, rows };
}
