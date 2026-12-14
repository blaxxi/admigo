import type { FieldDef, ResourceDef } from "@admigo/core";
import { snakeCase } from "es-toolkit/string";
import type { PeriodUnit } from "@/shared/lib";
import { titleField } from "./presentation";

const UNIT = /^(year|month|week|day)(_(at|on|start))?$/;
const DATES: ReadonlySet<FieldDef["type"]> = new Set(["date", "datetime"]);

export function periodUnit(field: FieldDef): PeriodUnit | undefined {
  if (!DATES.has(field.type)) return undefined;
  const unit = UNIT.exec(snakeCase(field.name))?.[1];
  return unit === "year" || unit === "month" || unit === "week" || unit === "day"
    ? unit
    : undefined;
}

export function periodField(def: ResourceDef): FieldDef | undefined {
  if (titleField(def) !== undefined) return undefined;
  return def.fields.find((field) => periodUnit(field) !== undefined);
}
