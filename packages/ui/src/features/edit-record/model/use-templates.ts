import type { FieldDef } from "@admigo/core";
import { isEqual } from "es-toolkit/predicate";
import { useEffect, useMemo, useRef } from "react";
import { useWatch } from "react-hook-form";
import type { UseFormReturn } from "react-hook-form";
import { templateOf } from "./form-values";

type Values = Record<string, unknown>;

export function useTemplates(fields: readonly FieldDef[], methods: UseFormReturn<Values>): void {
  const templated = useMemo(
    () => fields.filter((field) => field.initial?.by !== undefined),
    [fields],
  );
  const names = useMemo(
    () => templated.map((field) => field.initial?.by ?? field.name),
    [templated],
  );
  const watched: unknown[] = useWatch({ control: methods.control, name: names });
  const seen = useRef<readonly unknown[] | undefined>(undefined);
  useEffect(() => {
    const before = seen.current;
    seen.current = watched;
    if (before === undefined) return;
    templated.forEach((field, index) => {
      if (isEqual(before[index], watched[index])) return;
      const by = field.initial?.by ?? field.name;
      const current: unknown = methods.getValues(field.name);
      const previous = templateOf(field, { [by]: before[index] });
      if (current !== undefined && current !== null && !isEqual(current, previous)) return;
      methods.setValue(field.name, templateOf(field, { [by]: watched[index] }) ?? null, {
        shouldDirty: true,
      });
    });
  }, [templated, watched, methods]);
}
