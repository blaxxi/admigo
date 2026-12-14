import type { FieldDef, ResourceDef } from "../../model/index.js";
import type { Secondary } from "../../model/resource.js";
import { templatePaths } from "../../rules/template.js";
import type { ConfigIssue } from "../types.js";
import { nameWords } from "../../primitives/name.js";
import { isCodeWord } from "../../primitives/vocabulary.js";

const PLACEHOLDER = /\{[^{}]*\}/gu;
const SEPARATOR = /[•·|]|\s[–—/]\s/u;
const CODE_LIKE: ReadonlySet<string> = new Set([
  "number",
  "no",
  "num",
  "key",
  "ref",
  "reference",
  "platform",
  "source",
  "category",
  "type",
  "kind",
]);

function rootOf(path: string): string {
  return path.split(/[.[]/u)[0] ?? path;
}

function isCode(resource: ResourceDef, field: FieldDef | undefined, name: string): boolean {
  const word = nameWords(name).at(-1) ?? "";
  if (name === resource.idField || isCodeWord(word) || CODE_LIKE.has(word)) return true;
  return field !== undefined && (field.format === "identifier" || field.type === "enum");
}

function crowdedSecondary(
  resource: ResourceDef,
  field: FieldDef,
  key: string,
  template: string | undefined,
): ConfigIssue | undefined {
  if (template === undefined) return undefined;
  const paths = new Set(templatePaths(template).map(rootOf));
  if (paths.size <= 1 && !SEPARATOR.test(template.replaceAll(PLACEHOLDER, ""))) return undefined;
  return {
    code: "field.crowdedSecondary",
    resource: resource.name,
    field: field.name,
    path: `resources.${resource.name}.fields.${field.name}.${key}`,
    message: `The secondary line "${template}" joins several values; a cell shows one value and at most one short related field, so give the others their own columns`,
    severity: "warning",
  };
}

function lines(key: string, secondary: Secondary | undefined): readonly [string, string][] {
  if (secondary === undefined) return [];
  if (typeof secondary === "string") return [[key, secondary]];
  return secondary.map((line, index) => [`${key}[${index}]`, line]);
}

function secondaries(resource: ResourceDef, field: FieldDef): readonly ConfigIssue[] {
  return [
    ...lines("secondary", field.secondary),
    ...lines("surfaces.list.secondary", field.surfaces?.list?.secondary),
  ].flatMap(([key, template]) => crowdedSecondary(resource, field, key, template) ?? []);
}

function codeTitle(resource: ResourceDef): ConfigIssue | undefined {
  const title = resource.fields.find((field) => field.name === resource.titleField);
  const derive = title?.derive;
  if (derive === undefined || !("template" in derive)) return undefined;
  const codes = templatePaths(derive.template)
    .map(rootOf)
    .filter((name) =>
      isCode(
        resource,
        resource.fields.find((field) => field.name === name),
        name,
      ),
    );
  if (codes.length === 0) return undefined;
  return {
    code: "resource.codeTitle",
    resource: resource.name,
    field: "",
    path: `resources.${resource.name}.titleField`,
    message: `The title "${derive.template}" is composed from ${codes.join(", ")}; build titles from name-like fields and keep ids, codes and categories in their own columns`,
    severity: "warning",
  };
}

export function oneValueIssues(resource: ResourceDef): readonly ConfigIssue[] {
  const title = codeTitle(resource);
  return [
    ...resource.fields.flatMap((field) => secondaries(resource, field)),
    ...(title === undefined ? [] : [title]),
  ];
}
