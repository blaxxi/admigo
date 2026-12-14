import { isEmptyValue } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import { useEffect } from "react";
import { useFormContext } from "react-hook-form";
import { preselectedOptions, useSourceOptions } from "@/entities/resource";

type Values = Record<string, unknown>;

export function hasPreselect(field: FieldDef): boolean {
  const source = field.options;
  return (
    source !== undefined &&
    source.kind !== "static" &&
    (source.preselectWhen !== undefined || source.preselect !== undefined)
  );
}

export function Preselect({
  field,
  name,
  values,
}: {
  readonly field: FieldDef;
  readonly name: string;
  readonly values: Readonly<Values> | undefined;
}): null {
  const { options } = useSourceOptions(field, values);
  const { getValues, getFieldState, resetField } = useFormContext<Values>();
  const source = field.options;
  const { type } = field;
  useEffect(() => {
    const chosen =
      source === undefined ? [] : preselectedOptions(source, options).map(({ value }) => value);
    const first = chosen[0];
    if (first === undefined || getFieldState(name).isDirty || !isEmptyValue(getValues(name)))
      return;
    resetField(name, { defaultValue: type === "list" ? chosen : first });
  }, [source, options, name, type, getValues, getFieldState, resetField]);
  return null;
}
