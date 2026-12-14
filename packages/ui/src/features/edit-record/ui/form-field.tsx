import { isEmptyValue } from "@admigo/core/primitives";
import type { Admin, AdminForm, FieldDef, Query } from "@admigo/core";
import { useId, useMemo } from "react";
import type { ReactElement } from "react";
import { useController, useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useAdmin } from "@/shared/api";
import { useLabel } from "@/shared/i18n";
import type { LabelSurface, Labels } from "@/shared/i18n";
import { sourceNeeds } from "@/entities/resource";
import { FieldRow } from "./field-row";

const SURFACE: LabelSurface = "form";

export type FieldShape = Pick<FieldDef, "type"> & Partial<Omit<FieldDef, "type">>;

export interface FormFieldProps {
  readonly name: string;
  readonly field?: string | FieldShape;
  readonly resource?: string;
  readonly operation?: string;
  readonly label?: string;
  readonly filters?: Query["filters"];
  readonly compact?: boolean;
  readonly labelHidden?: boolean;
  readonly optionalMark?: boolean;
  readonly icon?: boolean;
  readonly className?: string;
}

interface Resolved {
  readonly field: FieldDef;
  readonly label: string;
  readonly enumLabel: (value: string | number | boolean) => string;
  readonly form?: AdminForm;
}

function ownLabels(field: FieldDef) {
  return (value: string | number | boolean) =>
    field.surfaces?.form?.enumLabels?.[String(value)] ??
    field.enumLabels?.[String(value)] ??
    String(value);
}

function resolve(
  admin: Admin,
  label: Labels,
  name: string,
  props: Pick<FormFieldProps, "field" | "resource" | "operation">,
): Resolved {
  const wanted = typeof props.field === "string" ? props.field : name;
  if (typeof props.field === "object") {
    const field: FieldDef = {
      name,
      label: props.field.label ?? name,
      nullable: props.field.required !== true,
      readOnly: false,
      required: false,
      ...props.field,
    };
    return {
      field,
      label: field.surfaces?.form?.label ?? field.label,
      enumLabel: ownLabels(field),
    };
  }
  if (props.resource !== undefined) {
    const resource = admin.resource(props.resource);
    const field = resource.def.fields.find((candidate) => candidate.name === wanted);
    if (field === undefined) throw new Error(`"${props.resource}" has no field "${wanted}".`);
    return {
      field,
      label: label.field(resource.def, field, SURFACE),
      enumLabel: (value) => label.enumValue(resource.def, field, value, SURFACE),
      form: resource.form("create"),
    };
  }
  if (props.operation !== undefined) {
    const form = admin.operationForm(props.operation);
    const operation = admin.config.operations.find((candidate) => candidate.id === props.operation);
    const field =
      form.fields.find((candidate) => candidate.name === wanted) ??
      operation?.params.find((param) => param.name === wanted)?.field;
    if (field === undefined) throw new Error(`"${props.operation}" has no input "${wanted}".`);
    return {
      field,
      label: field.surfaces?.form?.label ?? field.label,
      enumLabel: ownLabels(field),
      form,
    };
  }
  throw new Error(`Give "${name}" a field, a resource or an operation.`);
}

export function FormField({
  name,
  field: given,
  resource,
  operation,
  label: shownLabel,
  filters,
  compact = true,
  labelHidden = false,
  optionalMark = true,
  icon = true,
  className,
}: FormFieldProps): ReactElement {
  const { t } = useTranslation();
  const admin = useAdmin();
  const labels = useLabel();
  const id = useId();
  const { control } = useFormContext();
  const resolved = useMemo(
    () => resolve(admin, labels, name, { field: given, resource, operation }),
    [admin, labels, name, given, resource, operation],
  );
  const { field } = resolved;
  const watching = sourceNeeds(field).watched.length > 0;
  const values: Readonly<Record<string, unknown>> = useWatch({ control, disabled: !watching });
  const schema = resolved.form?.fieldSchemas[field.name];
  const { field: input, fieldState } = useController({
    name,
    control,
    rules: {
      validate: async (value: unknown) => {
        if (schema !== undefined) {
          const result = await schema["~standard"].validate(value);
          return result.issues?.[0]?.message ?? true;
        }
        return field.required && isEmptyValue(value)
          ? (field.messages?.["required"] ?? t(($) => $.validation.required))
          : true;
      },
    },
  });
  return (
    <FieldRow
      id={id}
      field={field}
      label={shownLabel ?? resolved.label}
      value={input.value}
      {...(watching ? { values } : {})}
      error={fieldState.error?.message}
      invalid={fieldState.invalid}
      compact={compact}
      labelHidden={labelHidden}
      optionalMark={optionalMark}
      icon={icon}
      className={className}
      resource={resource}
      filters={filters}
      enumLabel={resolved.enumLabel}
      onChange={input.onChange}
      onBlur={input.onBlur}
    />
  );
}
