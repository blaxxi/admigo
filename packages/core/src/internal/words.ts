import pluralize from "pluralize-esm";

export function singularName(value: string): string {
  return pluralize.singular(value);
}

export function pluralName(value: string): string {
  return pluralize.plural(value);
}
