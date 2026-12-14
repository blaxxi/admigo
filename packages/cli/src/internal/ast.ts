export interface Node {
  readonly type: string;
  readonly [key: string]: unknown;
}

const SKIPPED: ReadonlySet<string> = new Set([
  "loc",
  "start",
  "end",
  "range",
  "extra",
  "tokens",
  "comments",
  "leadingComments",
  "trailingComments",
]);

export function isNode(value: unknown): value is Node {
  return (
    typeof value === "object" && value !== null && typeof Reflect.get(value, "type") === "string"
  );
}

function children(node: Node): readonly Node[] {
  return Object.entries(node).flatMap(([key, value]) =>
    SKIPPED.has(key) ? [] : [value].flat().filter(isNode),
  );
}

export function walk(root: unknown, visit: (node: Node) => void): void {
  if (!isNode(root)) return;
  visit(root);
  for (const child of children(root)) walk(child, visit);
}

export function stringOf(node: unknown): string | undefined {
  return isNode(node) && node.type === "StringLiteral" && typeof node.value === "string"
    ? node.value
    : undefined;
}

export function keyOf(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  if (node.type === "Identifier" && typeof node.name === "string") return node.name;
  return node.type === "NumericLiteral" ? String(node.value) : stringOf(node);
}
