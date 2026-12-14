import type { FilterField, FilterQuery, FilterRule } from "@/shared/ui/reui";

const PIN = "pin:";

function firstOperator(field: FilterField): string | undefined {
  if (field.defaultOperator !== undefined) return field.defaultOperator;
  const operators =
    typeof field.operators === "function" ? field.operators(field) : field.operators;
  return operators?.[0]?.value;
}

export function withPinned(
  query: FilterQuery,
  pinned: readonly string[],
  fields: readonly FilterField[],
): FilterQuery {
  const shown = new Set(
    query.rules.flatMap((node) => (node.type === "rule" ? [node.path[0]] : [])),
  );
  const missing = pinned.flatMap((name): FilterRule[] => {
    if (shown.has(name)) return [];
    const field = fields.find((candidate) => candidate.id === name);
    const operator = field === undefined ? undefined : firstOperator(field);
    if (operator === undefined) return [];
    return [{ id: `${PIN}${name}`, type: "rule", path: [name], operator, value: undefined }];
  });
  return missing.length === 0 ? query : { ...query, rules: [...query.rules, ...missing] };
}
