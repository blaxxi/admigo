import { isEmptyValue } from "@admigo/core/primitives";
import type { FieldDef } from "@admigo/core";
import { toNumber } from "@/shared/lib";

export type Run = readonly [number, number];

export interface NumberRuns {
  readonly runs: readonly Run[];
  readonly blank: boolean;
}

function isDeclaredEmpty(field: FieldDef, value: unknown): boolean {
  return (
    (typeof value === "string" || typeof value === "number") &&
    field.emptyValues?.includes(value) === true
  );
}

export function isBlank(field: FieldDef, value: unknown): boolean {
  return isEmptyValue(value) || isDeclaredEmpty(field, value);
}

export function numberRuns(field: FieldDef, value: unknown): NumberRuns {
  const items = Array.isArray(value) ? value : [value];
  const blank = items.some((item) => isDeclaredEmpty(field, item));
  const numbers = [
    ...new Set(
      items.flatMap((item) => {
        const number = isDeclaredEmpty(field, item) ? undefined : toNumber(item);
        return number === undefined || !Number.isInteger(number) ? [] : [number];
      }),
    ),
  ].toSorted((a, b) => a - b);
  const runs: Run[] = [];
  for (const number of numbers) {
    const last = runs.at(-1);
    if (last !== undefined && number === last[1] + 1) runs[runs.length - 1] = [last[0], number];
    else runs.push([number, number]);
  }
  return { runs, blank };
}
