import { parseModule } from "magicast";
import { isNode, keyOf, walk } from "../../internal/ast.js";
import type { Node } from "../../internal/ast.js";

type Static = string | number | readonly Static[] | { readonly [key: string]: Static };

export interface ScriptFont {
  readonly family: string;
  readonly variable?: string;
}

const NEXT_GOOGLE = "next/font/google";

function program(text: string): Node | undefined {
  try {
    const ast: unknown = parseModule(text).$ast;
    return isNode(ast) ? ast : undefined;
  } catch {
    return undefined;
  }
}

function evaluate(node: unknown): Static | undefined {
  if (!isNode(node)) return undefined;
  switch (node.type) {
    case "StringLiteral":
    case "NumericLiteral":
      return typeof node.value === "string" || typeof node.value === "number"
        ? node.value
        : undefined;
    case "TSAsExpression":
    case "TSSatisfiesExpression":
      return evaluate(node.expression);
    case "ArrayExpression":
      return (Array.isArray(node.elements) ? node.elements : []).flatMap((element) => {
        const value = evaluate(element);
        return value === undefined ? [] : [value];
      });
    case "ObjectExpression": {
      const entries = (Array.isArray(node.properties) ? node.properties : []).flatMap(
        (property) => {
          if (!isNode(property) || property.type !== "ObjectProperty") return [];
          const key = keyOf(property.key);
          const value = evaluate(property.value);
          return key === undefined || value === undefined ? [] : [[key, value] as const];
        },
      );
      return Object.fromEntries(entries);
    }
    default:
      return undefined;
  }
}

function themeObject(root: Node): Static | undefined {
  let found: Static | undefined;
  walk(root, (node) => {
    if (found !== undefined || node.type !== "ObjectExpression") return;
    const properties = Array.isArray(node.properties) ? node.properties : [];
    if (properties.some((property) => isNode(property) && keyOf(property.key) === "theme"))
      found = evaluate(node);
  });
  return found;
}

function record(value: Static | undefined): Readonly<Record<string, Static>> {
  return typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, Static>)
    : {};
}

function flatten(prefix: string, value: Static, into: Map<string, string>): void {
  if (typeof value === "string" || typeof value === "number") {
    into.set(prefix, String(value));
    return;
  }
  if (Array.isArray(value)) {
    into.set(
      prefix,
      value.map((item) => (typeof item === "string" ? `"${item}"` : String(item))).join(", "),
    );
    return;
  }
  for (const [key, child] of Object.entries(value))
    flatten(key === "DEFAULT" ? prefix : `${prefix}-${key}`, child, into);
}

export function tailwindConfigTokens(text: string): Map<string, string> {
  const root = program(text);
  const tokens = new Map<string, string>();
  if (root === undefined) return tokens;
  const theme = record(record(themeObject(root)).theme);
  const sections = [theme, record(theme.extend)];
  for (const section of sections) {
    for (const [name, prefix] of [
      ["colors", "--color"],
      ["fontFamily", "--font"],
      ["borderRadius", "--radius"],
      ["spacing", "--spacing"],
    ] as const) {
      const value = section[name];
      if (value !== undefined) flatten(prefix, value, tokens);
    }
  }
  return tokens;
}

function familyName(identifier: string): string {
  return identifier.replaceAll("_", " ");
}

export function scriptFonts(text: string): ScriptFont[] {
  if (!text.includes(NEXT_GOOGLE)) return [];
  const root = program(text);
  if (root === undefined) return [];
  const imported = new Map<string, string>();
  const fonts: ScriptFont[] = [];
  walk(root, (node) => {
    if (
      node.type === "ImportDeclaration" &&
      isNode(node.source) &&
      node.source.value === NEXT_GOOGLE
    )
      for (const specifier of Array.isArray(node.specifiers) ? node.specifiers : []) {
        if (!isNode(specifier) || specifier.type !== "ImportSpecifier") continue;
        const local = keyOf(specifier.local);
        const name = keyOf(specifier.imported);
        if (local !== undefined && name !== undefined) imported.set(local, familyName(name));
      }
  });
  walk(root, (node) => {
    if (node.type !== "CallExpression") return;
    const family = imported.get(keyOf(node.callee) ?? "");
    if (family === undefined) return;
    const [options] = Array.isArray(node.arguments) ? node.arguments : [];
    const variable = record(evaluate(options)).variable;
    fonts.push(typeof variable === "string" ? { family, variable } : { family });
  });
  return fonts;
}
