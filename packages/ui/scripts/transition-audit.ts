import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import ts from "typescript";

export type FindingKind = "missing" | "all" | "layout";

export interface Finding {
  readonly file: string;
  readonly line: number;
  readonly kind: FindingKind;
  readonly classes: string;
}

export interface Allowance {
  readonly file: string;
  readonly kind: FindingKind;
  readonly contains: string;
  readonly reason: string;
}

const STATE_VARIANT =
  /^(?:(?:group|peer|in)-)?(?:hover|focus-visible|focus|focus-within|active|aria-selected|aria-checked|aria-expanded|aria-pressed|aria-current|aria-\[[^\]]+\]|data-\[state=[^\]]+\]|data-active|data-highlighted|data-selected|data-checked|data-pressed|data-open)(?:\/[\w-]+)?$/;
const VISUAL_UTILITY =
  /^-?(?:bg|text|border|shadow|opacity|ring|scale|translate|fill|stroke|decoration|from|to|inset-shadow)(?:-|$)/;
const TRANSITION = /^transition(?:-(?!none\b)[\w[\],-]+)?$/;
const LAYOUT_PROPERTY = /\b(?:width|height|top|left|right|bottom|margin|padding|inset)\b/;
const SOURCE_FILE = /\.tsx?$/;

function utilityOf(token: string): { readonly variants: readonly string[]; readonly base: string } {
  const parts = token.replace(/^!/, "").split(/:(?![^[]*\])/);
  const base = parts.at(-1) ?? "";
  return { variants: parts.slice(0, -1), base: base.replace(/^!/, "") };
}

function isStateful(token: string): boolean {
  const { variants, base } = utilityOf(token);
  if (variants.length === 0 || !VISUAL_UTILITY.test(base)) return false;
  return variants.some((variant) => STATE_VARIANT.test(variant));
}

function isTransition(token: string): boolean {
  return TRANSITION.test(utilityOf(token).base);
}

function layoutTransition(token: string): boolean {
  const { base } = utilityOf(token);
  if (!base.startsWith("transition-[")) return false;
  return LAYOUT_PROPERTY.test(base);
}

function collectStrings(node: ts.Node, into: string[]): void {
  if (ts.isStringLiteralLike(node)) {
    into.push(node.text);
    return;
  }
  if (ts.isTemplateExpression(node)) {
    into.push(node.head.text, ...node.templateSpans.map((span) => span.literal.text));
  }
  ts.forEachChild(node, (child) => collectStrings(child, into));
}

function isClassNameAttribute(node: ts.Node): node is ts.JsxAttribute {
  return ts.isJsxAttribute(node) && node.name.getText() === "className";
}

function isClassNameProperty(node: ts.Node): node is ts.PropertyAssignment {
  return ts.isPropertyAssignment(node) && node.name.getText() === "className";
}

function isCva(node: ts.Node): node is ts.CallExpression {
  return ts.isCallExpression(node) && node.expression.getText() === "cva";
}

function classScopes(source: ts.SourceFile): readonly ts.Node[] {
  const scopes: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (isCva(node) || isClassNameAttribute(node) || isClassNameProperty(node)) {
      scopes.push(node);
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return scopes;
}

export function auditSource(text: string, file: string): readonly Finding[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return classScopes(source).flatMap((scope): Finding[] => {
    const strings: string[] = [];
    collectStrings(scope, strings);
    const tokens = strings.flatMap((value) => value.split(/\s+/)).filter(Boolean);
    const line = source.getLineAndCharacterOfPosition(scope.getStart()).line + 1;
    const findings: Finding[] = [];
    const at = (kind: FindingKind, classes: string) => findings.push({ file, line, kind, classes });
    for (const token of tokens) {
      if (utilityOf(token).base === "transition-all") at("all", token);
      if (layoutTransition(token)) at("layout", token);
    }
    const stateful = tokens.filter(isStateful);
    if (stateful.length > 0 && !tokens.some(isTransition)) at("missing", stateful.join(" "));
    return findings;
  });
}

async function sourceFiles(directory: string): Promise<readonly string[]> {
  const entries = await readdir(directory, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && SOURCE_FILE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

function allowed(finding: Finding, allowances: readonly Allowance[]): boolean {
  return allowances.some(
    (allowance) =>
      allowance.file === finding.file &&
      allowance.kind === finding.kind &&
      finding.classes.includes(allowance.contains),
  );
}

export async function auditDirectory(
  directory: string,
  allowances: readonly Allowance[] = [],
): Promise<readonly Finding[]> {
  const files = await sourceFiles(directory);
  const findings = await Promise.all(
    files.map(async (path) => auditSource(await readFile(path, "utf8"), relative(directory, path))),
  );
  return findings.flat().filter((finding) => !allowed(finding, allowances));
}
