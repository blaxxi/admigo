import { presets } from "@admigo/core/openapi";
import { isRecord } from "@admigo/core/primitives";
import type { RestQueryMapping } from "@admigo/core/openapi";
import { field, resource } from "./types.js";
import type { Recipe, SourceFile } from "./types.js";
import type { FieldDef } from "@admigo/core";

const BRACKET_OPERATORS = ["eq", "neq", "lt", "lte", "gt", "gte", "in", "contains"];
const SEARCH_NAMES = ["search", "q", "query", "keyword"];
const PAGINATOR_KEYS = ['"current_page"', '"last_page"'];

function flatLaravel(search?: string): RestQueryMapping {
  const { sort, page, response, writes, errors } = presets.laravel;
  return {
    filter: { ...presets.laravel.filter, param: "{field}", ops: { eq: "", in: "" } },
    ...(search !== undefined && { search: { param: search } }),
    sort,
    page,
    response,
    ...(writes !== undefined && { writes }),
    ...(errors !== undefined && { errors }),
  };
}

function queryParams(document: unknown): string[] {
  const parameters: string[] = [];
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    if ("in" in value && value.in === "query" && "name" in value && typeof value.name === "string")
      parameters.push(value.name);
    Object.values(value).forEach(visit);
  }
  visit(document);
  return parameters;
}

function commonest(names: readonly string[], candidates: readonly string[]): string | undefined {
  const counts = candidates.map((name) => [name, names.filter((n) => n === name).length] as const);
  const [best] = counts.filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]);
  return best?.[0];
}

function laravelMapping(document: unknown): string | RestQueryMapping | undefined {
  if (!isRecord(document)) return undefined;
  const parameters = queryParams(document);
  if (!parameters.some((name) => name.startsWith("filter["))) {
    const text = JSON.stringify(document);
    return PAGINATOR_KEYS.every((key) => text.includes(key))
      ? flatLaravel(commonest(parameters, SEARCH_NAMES))
      : undefined;
  }
  const operators = parameters
    .map((name) => name.match(/^filter\[[^\]]+\]\[(\w+)\]$/)?.[1])
    .filter((op): op is string => op !== undefined && BRACKET_OPERATORS.includes(op));
  if (!operators.length) return "laravel";
  return {
    ...presets.laravel,
    filter: {
      ...presets.laravel.filter,
      param: "filter[{field}][{op}]",
      opStyle: "param-template",
      ops: {
        ...presets.laravel.filter.ops,
        ...Object.fromEntries(operators.map((op) => [op, op])),
      },
    },
  };
}

function expressions(content: string, outer = false): string[] {
  const values: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let index = 0; index < content.length; index++) {
    const character = content[index]!;
    if (quote) {
      if (character === "\\") index++;
      else if (character === quote) quote = "";
      continue;
    }
    if (character === "'" || character === '"') quote = character;
    else if ("[{(".includes(character)) depth++;
    else if ("]})".includes(character)) {
      depth--;
      if (outer && depth === 0) return [content.slice(1, index)];
    } else if (character === "," && depth === 0) {
      values.push(content.slice(start, index).trim());
      start = index + 1;
    }
  }
  values.push(content.slice(start).trim());
  return values;
}

function rulesField(name: string, rules: string): FieldDef {
  const tokens = rules.split("|");
  const type = tokens.includes("integer")
    ? "integer"
    : tokens.some((token) => /^(?:numeric|decimal|float|double)(?::|$)/.test(token))
      ? "number"
      : tokens.includes("boolean")
        ? "boolean"
        : tokens.includes("email")
          ? "email"
          : tokens.includes("date")
            ? "datetime"
            : tokens.includes("array")
              ? "json"
              : "string";
  const text = type === "string" || type === "email";
  const constraints: Record<string, number> = {};
  for (const [rule, key] of [
    ["max", text ? "maxLength" : "maximum"],
    ["min", text ? "minLength" : "minimum"],
  ]) {
    const value = rules.match(new RegExp(`(?:^|\\|)${rule}:(-?\\d+(?:\\.\\d+)?)(?:\\||$)`))?.[1];
    if (value !== undefined) constraints[key!] = Number(value);
  }
  return {
    ...field(name, type),
    required: tokens.includes("required"),
    nullable: tokens.includes("nullable"),
    constraints: constraints as FieldDef["constraints"],
  };
}

function staticRules(expression: string, body: string): string[] {
  const literal = expression.trim().match(/^(['"])(.*?)\1$/s)?.[2];
  if (literal !== undefined) return literal.split("|");
  if (expression.startsWith("["))
    return expressions(expressions(expression, true)[0] ?? "").flatMap((value) =>
      staticRules(value, body),
    );
  const variable = expression.match(/^\.\.\.\$(\w+)$/)?.[1];
  const assignment = variable && body.match(new RegExp(`\\$${variable}\\s*=\\s*([^;]+);`))?.[1];
  return assignment ? [...assignment.matchAll(/['"]([^'"]+)['"]/g)].map((match) => match[1]!) : [];
}

function requestFields(
  file: SourceFile,
  files: SourceFile[],
  seen = new Set<string>(),
): Map<string, FieldDef> {
  if (seen.has(file.path)) return new Map();
  seen.add(file.path);
  const method = file.content.match(/function\s+rules\s*\([^)]*\)[^{]*\{/);
  const body = method
    ? (expressions(file.content.slice(method.index! + method[0].length - 1), true)[0] ?? "")
    : file.content;
  const fields = new Map<string, FieldDef>();
  for (const reference of body.matchAll(/\b(\w+)::rules\s*\(/g)) {
    const helper = files.find((candidate) => candidate.path.endsWith(`/${reference[1]}.php`));
    if (helper)
      for (const [name, field] of requestFields(helper, files, seen)) fields.set(name, field);
  }
  for (const match of body.matchAll(/['"](\w+)['"]\s*=>\s*/g)) {
    const value = body.slice(match.index! + match[0].length);
    const expression = value.startsWith("[")
      ? `[${expressions(value, true)[0] ?? ""}]`
      : value.match(/^(['"])(.*?)\1/s)?.[0];
    if (expression)
      fields.set(match[1]!, rulesField(match[1]!, staticRules(expression, body).join("|")));
  }
  return fields;
}

export const laravel = {
  name: "laravel",
  dependencies: ["laravel/framework"],
  mapping: "laravel",
  codeMapping: (dependencies) =>
    dependencies.has("spatie/laravel-query-builder") ? "laravel" : flatLaravel(),
  inferMapping: laravelMapping,
  adminDirectory: "resources/admin",
  auth: {
    sessionPreset: "sanctum",
    sessionRoutes: ["/login", "/logout", "/sanctum"],
    disableGateway: true,
    csrf: { cookie: "XSRF-TOKEN", header: "X-XSRF-TOKEN", expiredStatus: 419 },
  },
  sourceHints: (dependencies) =>
    dependencies.has("dedoc/scramble")
      ? [
          "Scramble serves this API's OpenAPI schema. For a fuller import run `php artisan scramble:export --path=openapi.json` in the backend and pass --input openapi.json, or pass --input <api origin>/docs/api.json with --allow-read.",
        ]
      : [],
  patterns: [
    "routes/**/*.php",
    "app/Models/**/*.php",
    "app/Http/Requests/**/*.php",
    "bootstrap/app.php",
  ],
  extract(files) {
    const resources = new Map<string, ReturnType<typeof resource>>();
    const apiPrefix =
      files
        .find((file) => file.path === "bootstrap/app.php")
        ?.content.match(/\bapiPrefix\s*:\s*['"]([^'"]*)['"]/)?.[1] ?? "api";
    for (const file of files.filter((file) => file.path.startsWith("routes/"))) {
      const prefix = file.path === "routes/api.php" ? apiPrefix : "";
      for (const match of file.content.matchAll(
        /Route::(?:apiResource|resource)\(\s*['"]([^'"]+)['"]\s*,\s*(\w+)Controller/g,
      )) {
        const name = match[1]!;
        const model = match[2]!;
        const modelFile = files.find((file) => file.path.endsWith(`/Models/${model}.php`));
        const fields = new Map<string, FieldDef>([["id", field("id", "integer")]]);
        const fillable =
          modelFile?.content.match(/(?:\$fillable\s*=\s*|#\[Fillable\(\s*)\[([^\]]+)\]/s)?.[1] ??
          "";
        for (const match of fillable.matchAll(/['"](\w+)['"]/g))
          fields.set(match[1]!, field(match[1]!));
        const castBlock =
          modelFile?.content.match(
            /(?:\$casts\s*=|function\s+casts[\s\S]*?return)\s*\[([^\]]+)\]/,
          )?.[1] ?? "";
        for (const cast of castBlock.matchAll(/['"](\w+)['"]\s*=>\s*['"]([^'"]+)['"]/g))
          fields.set(cast[1]!, rulesField(cast[1]!, cast[2]!));
        const requests = files.filter((file) =>
          ["Store", "Update"].some((action) =>
            file.path.endsWith(`/Requests/${action}${model}Request.php`),
          ),
        );
        for (const request of requests)
          for (const [name, inferred] of requestFields(request, files)) {
            const existing = fields.get(name);
            fields.set(name, {
              ...inferred,
              required: existing?.required === true || inferred.required,
            });
          }
        const path = `/${[prefix, name].filter(Boolean).join("/")}`.replace(/\/{2,}/g, "/");
        resources.set(name, resource(name, path, [...fields.values()]));
      }
    }
    return [...resources.values()];
  },
} satisfies Recipe;
