import { escapeRegExp } from "es-toolkit/string";
import type { ActionDef, ResourceDef, ValidationSettings } from "../../model/index.js";
import type { ConfigIssue } from "../types.js";

function routedValidation(settings: ValidationSettings | undefined): boolean {
  return typeof settings?.server === "object";
}

function inputTexts(action: ActionDef): readonly string[] {
  return Object.values(action.input ?? {}).flatMap((source) =>
    typeof source === "string" ? [source] : Array.isArray(source) ? source : [],
  );
}

function readsField(action: ActionDef, name: string): boolean {
  const token = new RegExp(`(^|[.{$\\s])${escapeRegExp(name)}($|[}|.\\s])`, "u");
  return inputTexts(action).some((text) => token.test(text));
}

export function invertedIssues(
  resource: ResourceDef,
  actions: readonly ActionDef[],
  owner: (action: ActionDef) => string | undefined,
): ConfigIssue[] {
  const own = actions.filter((action) => owner(action) === resource.name);
  return resource.fields.flatMap((field) => {
    if (field.invert !== true) return [];
    const issue = (message: string): ConfigIssue => ({
      code: "field.invalidMetadata",
      resource: resource.name,
      field: field.name,
      path: `resources.${resource.name}.fields.${field.name}.invert`,
      message,
    });
    const issues: ConfigIssue[] = [];
    if (routedValidation(resource.validation))
      issues.push(
        issue(
          "validation.server sends form values to an operation by its own body names, which an inverted field cannot be mapped to",
        ),
      );
    const reader = own.find((action) => readsField(action, field.name));
    if (reader !== undefined)
      issues.push(
        issue(`Action "${reader.operationId}" sends the field to an operation it cannot flip`),
      );
    return issues;
  });
}
