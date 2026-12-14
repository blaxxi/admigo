import { isRecord } from "@admigo/core/primitives";
import { presets } from "@admigo/core/openapi";
import type { RestAdapterOptions, RestQueryMapping } from "@admigo/core/openapi";
import { builtinRecipes } from "./recipes/builtin.js";

type Form = NonNullable<NonNullable<RestQueryMapping["writes"]>["form"]>;
type ItemEnvelope = NonNullable<RestQueryMapping["response"]["itemEnvelope"]>;

const ENVELOPE_KEY = "data";
const FORM_TYPES = ["multipart/form-data", "application/x-www-form-urlencoded"];
const BRACKET_KEY = /\[[^\]]*\]/;
const BRACKET_FORM: Form = {
  trueValue: "1",
  falseValue: "0",
  nullValue: "",
  nestedKey: "{parent}[{key}]",
};

function resolved(document: unknown, value: unknown, seen = new Set<string>()): unknown {
  if (!isRecord(value) || typeof value["$ref"] !== "string") return value;
  const ref = value["$ref"];
  if (!ref.startsWith("#/") || seen.has(ref)) return undefined;
  const target = ref
    .slice(2)
    .split("/")
    .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"))
    .reduce<unknown>((node, part) => (isRecord(node) ? node[part] : undefined), document);
  return resolved(document, target, new Set([...seen, ref]));
}

function properties(document: unknown, schema: unknown): Record<string, unknown> {
  const value = resolved(document, schema);
  if (!isRecord(value)) return {};
  const own = isRecord(value["properties"]) ? value["properties"] : {};
  const members = Array.isArray(value["allOf"]) ? value["allOf"] : [];
  return Object.assign({}, ...members.map((member) => properties(document, member)), own);
}

function isObjectSchema(document: unknown, schema: unknown): boolean {
  const value = resolved(document, schema);
  return (
    isRecord(value) &&
    (value["type"] === "object" || Object.keys(properties(document, value)).length > 0)
  );
}

interface Operation {
  readonly path: string;
  readonly method: string;
  readonly operation: Record<string, unknown>;
}

function operations(document: unknown): Operation[] {
  const paths = isRecord(document) && isRecord(document["paths"]) ? document["paths"] : {};
  return Object.entries(paths).flatMap(([path, item]) =>
    isRecord(item)
      ? Object.entries(item).flatMap(([method, operation]) =>
          isRecord(operation) ? [{ path, method, operation }] : [],
        )
      : [],
  );
}

function itemSchema(operation: Record<string, unknown>): unknown {
  const responses = isRecord(operation["responses"]) ? operation["responses"] : {};
  const [, response] = Object.entries(responses).find(([status]) => /^2\d\d$/.test(status)) ?? [];
  if (!isRecord(response)) return undefined;
  if (response["schema"] !== undefined) return response["schema"];
  const content = isRecord(response["content"]) ? response["content"] : {};
  const [, media] = Object.entries(content).find(([type]) => type.includes("json")) ?? [];
  return isRecord(media) ? media["schema"] : undefined;
}

function itemEnvelopeOf(document: unknown): ItemEnvelope | undefined {
  const shapes = operations(document)
    .filter(({ path, method }) => method === "get" && /\/\{[^}]+\}$/.test(path))
    .map(({ operation }) => properties(document, itemSchema(operation)))
    .filter((fields) => Object.keys(fields).length > 0);
  const wrapped = shapes.filter(
    (fields) =>
      !Object.hasOwn(fields, "id") &&
      Object.hasOwn(fields, ENVELOPE_KEY) &&
      isObjectSchema(document, fields[ENVELOPE_KEY]),
  );
  if (wrapped.length === 0 || wrapped.length !== shapes.length) return undefined;
  const siblings = new Set(
    wrapped.flatMap((fields) => Object.keys(fields).filter((key) => key !== ENVELOPE_KEY)),
  );
  return { key: ENVELOPE_KEY, siblings: [...siblings].sort() };
}

function formKeys(document: unknown, operation: Record<string, unknown>): string[] {
  const parameters = Array.isArray(operation["parameters"]) ? operation["parameters"] : [];
  const fields = parameters
    .map((parameter) => resolved(document, parameter))
    .filter((parameter) => isRecord(parameter) && parameter["in"] === "formData")
    .flatMap((parameter) =>
      isRecord(parameter) && typeof parameter["name"] === "string" ? [parameter["name"]] : [],
    );
  const body = resolved(document, operation["requestBody"]);
  const content = isRecord(body) && isRecord(body["content"]) ? body["content"] : {};
  return [
    ...fields,
    ...FORM_TYPES.flatMap((type) => {
      const media = content[type];
      return isRecord(media) ? Object.keys(properties(document, media["schema"])) : [];
    }),
  ];
}

function formEncodingOf(document: unknown): Form | undefined {
  const keys = operations(document).flatMap(({ operation }) => formKeys(document, operation));
  return keys.some((key) => BRACKET_KEY.test(key)) ? BRACKET_FORM : undefined;
}

export function inferMapping(document: unknown): RestAdapterOptions["mapping"] {
  for (const recipe of builtinRecipes) {
    const mapping = recipe.inferMapping?.(document);
    if (mapping !== undefined) return mapping;
  }
  const itemEnvelope = itemEnvelopeOf(document);
  const form = formEncodingOf(document);
  if (itemEnvelope === undefined && form === undefined) return "generic";
  return {
    ...presets.generic,
    ...(itemEnvelope && { response: { ...presets.generic.response, itemEnvelope } }),
    ...(form && { writes: { form } }),
  };
}
