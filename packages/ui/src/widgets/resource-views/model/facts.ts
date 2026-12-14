import type { FieldDef, ResourceDef } from "@admigo/core";
import { defaultView, factPriority, isKeyLike, listedFields, listShape } from "@/entities/resource";
import type { DataShape } from "@/entities/resource";

const HIDDEN: ReadonlySet<FieldDef["type"]> = new Set(["json", "object"]);
const COMPARE_FROM = 4;
const BLANK: ReadonlySet<string> = new Set(["null", '""', "[]"]);
const META = /^(created|updated|deleted|modified)(_?(at|on|by))?$/i;
export function cardFacts(
  def: ResourceDef,
  shape: DataShape,
  limit: number,
  skip: readonly (FieldDef | undefined)[] = [],
): readonly FieldDef[] {
  const taken = new Set(
    [
      shape.title,
      shape.image,
      shape.status,
      shape.avatar,
      shape.body,
      shape.description,
      ...skip,
    ].flatMap((field) => (field === undefined ? [] : [field.name])),
  );
  const names = defaultView(def)?.columns ?? listedFields(def).map((field) => field.name);
  return names
    .flatMap((name) => def.fields.filter((field) => field.name === name))
    .filter(
      (field) =>
        field.name !== def.idField &&
        !taken.has(field.name) &&
        !HIDDEN.has(field.type) &&
        !(field.type === "list" && listShape(field) === "items") &&
        !META.test(field.name) &&
        !(field.type === "translatable" && field !== shape.title) &&
        !isKeyLike(field),
    )
    .map((field, index) => ({ field, index, rank: factPriority(field) }))
    .sort((left, right) => left.rank - right.rank || left.index - right.index)
    .map(({ field }) => field)
    .slice(0, limit);
}

export function informativeFacts(
  fields: readonly FieldDef[],
  rows: readonly Readonly<Record<string, unknown>>[],
  limit: number,
): readonly FieldDef[] {
  const values = (field: FieldDef) =>
    new Set(rows.map((row) => JSON.stringify(row[field.name] ?? null)));
  return fields
    .filter((field) => {
      const seen = values(field);
      const blank = [...seen].every((value) => BLANK.has(value));
      return rows.length === 0 || (!blank && (rows.length < COMPARE_FROM || seen.size > 1));
    })
    .slice(0, limit);
}
