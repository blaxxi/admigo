import postcss, { AtRule, Rule } from "postcss";
import type { ChildNode, Declaration, Node, Root } from "postcss";

export type Scheme = "light" | "dark";

export interface FontFace {
  readonly family: string;
  readonly src: string;
  readonly descriptors: readonly (readonly [string, string])[];
  readonly base: string;
}

export interface StyleTokens {
  readonly light: Map<string, string>;
  readonly dark: Map<string, string>;
  readonly faces: FontFace[];
  readonly imports: { readonly url: string; readonly base: string }[];
  readonly rootFonts: string[];
}

const ROOT_PART = /^(?::root|html|body|:host)?(?:\.[\w-]+|\[[^\]]+\]|:(?:not|where|is)\([^)]*\))*$/;
const NEGATION = /:not\([^)]*\)/g;
const DARK = /dark/i;
const DARK_MEDIA = /prefers-color-scheme\s*:\s*dark/i;
const FACE_DESCRIPTORS = ["font-style", "font-weight", "font-display", "unicode-range"];
const URL = /url\(\s*(["']?)([^"')]+)\1\s*\)/;
const IMPORT_URL = /^(?:url\(\s*)?(["'])?([^"')\s]+)\1?\s*\)?/;

export function emptyTokens(): StyleTokens {
  return { light: new Map(), dark: new Map(), faces: [], imports: [], rootFonts: [] };
}

function parsed(css: string): Root | undefined {
  try {
    return postcss.parse(css);
  } catch {
    return undefined;
  }
}

function rootLike(selector: string): boolean {
  const parts = selector.split(",").map((part) => part.trim());
  return parts.every((part) => part !== "" && ROOT_PART.test(part));
}

function schemeOf(node: Declaration): Scheme | undefined {
  let scheme: Scheme = "light";
  let rooted = false;
  for (let parent: Node | undefined = node.parent; parent; parent = parent.parent) {
    if (parent instanceof Rule) {
      if (!rootLike(parent.selector)) return undefined;
      rooted = true;
      if (DARK.test(parent.selector.replace(NEGATION, ""))) scheme = "dark";
    }
    if (parent instanceof AtRule) {
      if (parent.name === "theme") rooted = true;
      if (parent.name === "media" && DARK_MEDIA.test(parent.params)) scheme = "dark";
    }
  }
  return rooted ? scheme : undefined;
}

function face(rule: AtRule, base: string): FontFace | undefined {
  const values = new Map<string, string>();
  rule.each((child: ChildNode) => {
    if (child.type === "decl") values.set(child.prop.toLowerCase(), child.value);
  });
  const family = values.get("font-family")?.replace(/^["']|["']$/g, "");
  const src = values.get("src");
  if (family === undefined || src === undefined) return undefined;
  const descriptors = FACE_DESCRIPTORS.flatMap((name) => {
    const value = values.get(name);
    return value === undefined ? [] : [[name, value] as const];
  });
  return { family, src, descriptors, base };
}

export function fontFileOf(src: string): string | undefined {
  return URL.exec(src)?.[2];
}

export function collectTokens(into: StyleTokens, css: string, base: string): void {
  const root = parsed(css);
  if (root === undefined) return;
  root.walkDecls((decl) => {
    if (decl.prop.startsWith("--")) {
      const scheme = schemeOf(decl);
      if (scheme !== undefined) into[scheme].set(decl.prop, decl.value.trim());
      return;
    }
    if (decl.prop === "font-family" && schemeOf(decl) !== undefined)
      into.rootFonts.push(decl.value);
  });
  root.walkAtRules((rule) => {
    if (rule.name === "font-face") {
      const found = face(rule, base);
      if (found !== undefined) into.faces.push(found);
    }
    if (rule.name === "import") {
      const url = IMPORT_URL.exec(rule.params.trim())?.[2];
      if (url !== undefined) into.imports.push({ url, base });
    }
  });
}
