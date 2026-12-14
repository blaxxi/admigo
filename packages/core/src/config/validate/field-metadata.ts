import type { FieldDef, ResourceDef } from "../../model/index.js";
import type { ConfigIssue } from "../types.js";

const SIBLING_KEYS = ["exclusiveWith", "requiredTogether", "maximumFrom", "minimumFrom"] as const;

function siblingProblems(
  field: FieldDef,
  siblings: readonly FieldDef[],
  add: (key: string, message: string) => void,
): void {
  for (const key of SIBLING_KEYS) {
    const named = field[key];
    const names = named === undefined ? [] : typeof named === "string" ? [named] : named;
    if (names.some((name) => !siblings.some((other) => other.name === name)))
      add(key, `${key} must name sibling fields`);
  }
  const key = field.catalog?.key;
  if (key === undefined) return;
  const item = field.items?.fields?.find((candidate) => candidate.name === key);
  if (item?.enumValues === undefined || item.enumValues.length === 0)
    add("catalog.key", "Catalog key must name an item field with enum values");
}

export function validateBodyFields(
  operation: string,
  resource: string,
  fields: readonly FieldDef[],
): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  for (const field of fields)
    siblingProblems(field, fields, (key, message) =>
      issues.push({
        code: "field.invalidMetadata",
        resource,
        field: field.name,
        path: `operations.${operation}.fields.${field.name}.${key}`,
        message,
      }),
    );
  return issues;
}

export function validateFieldMetadata(resource: ResourceDef): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const visit = (field: FieldDef, path: string, siblings: readonly FieldDef[], root: string) => {
    const add = (key: string, message: string) =>
      issues.push({
        code: "field.invalidMetadata",
        resource: resource.name,
        field: root,
        path: `${path}.${key}`,
        message,
      });
    if ("scale" in field) add("scale", "Money scale belongs in money metadata");
    if ("itemType" in field) add("itemType", "Array values use list fields with items");
    if ((field.type === "list" || field.type === "translatable") && field.items === undefined)
      add("items", `${field.type} fields require an item definition`);
    if (field.items !== undefined && field.type !== "list" && field.type !== "translatable")
      add("items", "Only list and translatable fields accept items");
    if (field.locales !== undefined && field.type !== "translatable")
      add("locales", "Only translatable fields accept locales");
    if (field.requiredLocales !== undefined && field.type !== "translatable")
      add("requiredLocales", "Only translatable fields accept required locales");
    else if (
      field.locales !== undefined &&
      field.requiredLocales?.some((locale) => !field.locales?.includes(locale)) === true
    )
      add("requiredLocales", "Required locales must be listed in locales");
    siblingProblems(field, siblings, add);
    if (field.unitField !== undefined && !siblings.some((other) => other.name === field.unitField))
      add("unitField", "Unit field must name a sibling field");
    const topLevel = path === `resources.${resource.name}.fields.${root}`;
    if (field.invert === true && (field.type !== "boolean" || !topLevel))
      add("invert", "Only top-level boolean fields accept invert");
    if (field.money !== undefined && field.type !== "money")
      add("money", "Only money fields accept money metadata");
    if (field.money?.exponent !== undefined && field.money.scale !== "minor")
      add("money.exponent", "Only minor-unit money accepts an exponent");
    if (field.fields !== undefined && field.type !== "object" && field.type !== "relation")
      add("fields", "Only object and embedded relation fields accept child fields");
    if (field.relation !== undefined && field.type !== "relation")
      add("relation", "Only relation fields accept relation metadata");
    if (field.relation !== undefined && field.relation.kind !== "belongsTo")
      add("relation.kind", "Relation collections use list fields with relation items");
    if (
      field.relation !== undefined &&
      "polymorphic" in field.relation &&
      field.relation.polymorphic.location === "siblings"
    ) {
      const relation = field.relation.polymorphic;
      if (relation.idField !== field.name)
        add("relation.polymorphic.idField", "Sibling relation idField must name this field");
      if (!siblings.some((candidate) => candidate.name === relation.typeField))
        add(
          "relation.polymorphic.typeField",
          "Sibling relation typeField must name a sibling field",
        );
    }
    for (const child of field.fields ?? [])
      visit(child, `${path}.fields.${child.name}`, field.fields ?? [], root);
    if (field.items !== undefined) visit(field.items, `${path}.items`, [], root);
  };
  for (const field of resource.fields)
    visit(field, `resources.${resource.name}.fields.${field.name}`, resource.fields, field.name);
  for (const relation of resource.relations ?? []) {
    for (const field of relation.pivot ?? [])
      visit(
        field,
        `resources.${resource.name}.relations.${relation.name}.pivot.${field.name}`,
        relation.pivot ?? [],
        field.name,
      );
  }
  return issues;
}
