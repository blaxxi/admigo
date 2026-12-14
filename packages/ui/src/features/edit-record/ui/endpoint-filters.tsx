import { isEmptyValue } from "@admigo/core/primitives";
import { evaluateRule } from "@admigo/core";
import type { FieldDef } from "@admigo/core";
import { useId, useMemo } from "react";
import type { ReactElement } from "react";
import { useAdmin } from "@/shared/api";
import { FormRow } from "@/shared/ui/blocks";
import { FieldRow } from "./field-row";

type Values = Readonly<Record<string, unknown>>;

export interface EndpointFiltersProps {
  readonly operation: string;
  readonly value: Values;
  readonly onValueChange: (value: Values) => void;
  readonly only?: readonly string[];
  readonly label?: string;
  readonly className?: string;
}

function shownOf(fields: readonly FieldDef[], values: Values): readonly FieldDef[] {
  return fields.filter(
    (field) => field.visibleWhen === undefined || evaluateRule(field.visibleWhen, { ...values }),
  );
}

function enumLabel(field: FieldDef) {
  return (value: string | number | boolean) =>
    field.surfaces?.filter?.enumLabels?.[String(value)] ??
    field.enumLabels?.[String(value)] ??
    String(value);
}

export function EndpointFilters({
  operation,
  value,
  onValueChange,
  only,
  label,
  className,
}: EndpointFiltersProps): ReactElement {
  const admin = useAdmin();
  const id = useId();
  const fields = useMemo(
    () =>
      (admin.config.operations.find((candidate) => candidate.id === operation)?.params ?? [])
        .filter(
          (param) => param.in === "query" && (only === undefined || only.includes(param.name)),
        )
        .map((param) => param.field),
    [admin, operation, only],
  );
  const change = (name: string, next: unknown) => {
    const values = { ...value, [name]: next };
    onValueChange(
      Object.fromEntries(
        shownOf(fields, values).flatMap((field) =>
          !isEmptyValue(values[field.name]) ? [[field.name, values[field.name]]] : [],
        ),
      ),
    );
  };
  return (
    <FormRow label={label} className={className}>
      {shownOf(fields, value).map((field) => (
        <FieldRow
          key={field.name}
          id={`${id}-${field.name}`}
          field={field}
          label={field.surfaces?.filter?.label ?? field.label}
          value={value[field.name] ?? null}
          error={undefined}
          invalid={false}
          compact
          optionalMark={false}
          className="min-w-36"
          enumLabel={enumLabel(field)}
          onChange={(next) => change(field.name, next)}
          onBlur={() => undefined}
        />
      ))}
    </FormRow>
  );
}
