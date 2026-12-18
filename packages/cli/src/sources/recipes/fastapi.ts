import type { FieldDef } from "@admigo/core";
import { field, resource } from "./types.js";
import type { Recipe } from "./types.js";

export const fastapi = {
  name: "fastapi",
  dependencies: ["fastapi"],
  graphqlDependencies: ["strawberry-graphql", "graphene", "ariadne"],
  collection: "array",
  emptyHints: (baseUrl) => [
    `FastAPI serves OpenAPI at /openapi.json. Use --source openapi --input ${new URL("/openapi.json", baseUrl).href} --allow-read, or run admigo probe with explicit read consent.`,
  ],
  patterns: ["**/*.py"],
  extract(files) {
    const models = new Map<string, FieldDef[]>();
    for (const file of files) {
      for (const model of file.content.matchAll(
        /^class\s+(\w+)\([^\n]*BaseModel[^\n]*\):\s*\n((?:[ \t]+[^\n]*\n|\n)*)/gm,
      )) {
        const fields: FieldDef[] = [];
        for (const match of model[2]!.matchAll(/^\s+(\w+):\s*([^=\n]+)(?:=\s*([^\n]+))?/gm)) {
          const name = match[1]!;
          const annotation = match[2]!;
          const value = match[3] ?? "";
          const type = /\bint\b/.test(annotation)
            ? "integer"
            : /\bfloat\b/.test(annotation)
              ? "number"
              : /\bbool\b/.test(annotation)
                ? "boolean"
                : /datetime/.test(annotation)
                  ? "datetime"
                  : /\bdate\b/.test(annotation)
                    ? "date"
                    : /list|dict/.test(annotation)
                      ? "json"
                      : "string";
          const constraints: Record<string, number> = {};
          for (const [python, key] of [
            ["max_length", "maxLength"],
            ["min_length", "minLength"],
            ["ge", "minimum"],
            ["le", "maximum"],
            ["gt", "exclusiveMinimum"],
            ["lt", "exclusiveMaximum"],
          ] as const) {
            const number = value.match(
              new RegExp(`\\b${python}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)`),
            )?.[1];
            if (number) constraints[key] = Number(number);
          }
          fields.push({
            ...field(name, type),
            nullable: /None|Optional/.test(annotation),
            required: !value || (/^Field\(/.test(value) && !/default\s*=/.test(value)),
            constraints,
          });
        }
        models.set(model[1]!, fields);
      }
    }
    const resources = new Map<string, ReturnType<typeof resource>>();
    for (const file of files) {
      const prefix = file.content.match(/APIRouter\(\s*prefix\s*=\s*['"]([^'"]+)['"]/)?.[1] ?? "";
      for (const route of file.content.matchAll(/@\w+\.get\(\s*['"]([^'"]+)['"]\s*,?([^)]*)\)/g)) {
        const path = `${prefix}${route[1]}`;
        if (path.includes("{")) continue;
        const model = route[2]?.match(/response_model\s*=\s*(?:list|List|Sequence)\[(\w+)\]/)?.[1];
        if (!model) continue;
        const name = path.split("/").filter(Boolean).at(-1)!;
        const record = resource(name, path, models.get(model) ?? [field("id", "integer")]);
        resources.set(name, {
          ...record,
          operations: {
            ...record.operations,
            get: files.some((file) => file.content.includes(`${route[1]}/{`)),
          },
        });
      }
    }
    return [...resources.values()];
  },
} satisfies Recipe;
