import type { FieldDef, FieldType, FilterOp } from "../model/index.js";

const TEXT_OPS: readonly FilterOp[] = ["contains", "eq", "neq", "startsWith", "isNull"];
const CHOICE_OPS: readonly FilterOp[] = ["eq", "neq", "in", "notIn", "isNull"];
const LISTED_OPS: readonly FilterOp[] = ["in", "notIn"];
const RANGE_OPS: readonly FilterOp[] = ["eq", "neq", "gt", "gte", "lt", "lte", "isNull"];
const LIST_OPS: readonly FilterOp[] = ["hasAny", "hasAll", "hasNone", "isNull"];
const OPS_BY_TYPE: Partial<Record<FieldType, readonly FilterOp[]>> = {
  string: TEXT_OPS,
  text: TEXT_OPS,
  email: TEXT_OPS,
  url: TEXT_OPS,
  translatable: TEXT_OPS,
  enum: CHOICE_OPS,
  boolean: CHOICE_OPS,
  relation: CHOICE_OPS,
  number: RANGE_OPS,
  integer: RANGE_OPS,
  money: RANGE_OPS,
  date: RANGE_OPS,
  datetime: RANGE_OPS,
  list: LIST_OPS,
};
export function wholeFields(fields: readonly FieldDef[]): readonly FieldDef[] {
  return fields.map((field) => {
    const ops = OPS_BY_TYPE[field.type];
    return field.filterOps !== undefined || ops === undefined
      ? field
      : { ...field, filterOps: ops };
  });
}

export function listedFields(
  fields: readonly FieldDef[],
  names: readonly string[] | undefined,
): readonly FieldDef[] {
  return fields.map((field) => {
    const listed = names === undefined ? field.type === "enum" : names.includes(field.name);
    if (!listed) return field;
    const own = field.filterOps ?? [];
    return { ...field, filterOps: [...own, ...LISTED_OPS.filter((op) => !own.includes(op))] };
  });
}
