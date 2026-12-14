import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

type ModuleName =
  | "testing"
  | "model"
  | "errors"
  | "version"
  | "internal"
  | "primitives"
  | "rules"
  | "operations"
  | "adapter"
  | "query"
  | "i18n"
  | "transport"
  | "config"
  | "forms"
  | "admin"
  | "openapi"
  | "postgrest"
  | "graphql";

interface ImportEdge {
  readonly target: string;
  readonly typeOnly: boolean;
  readonly reexport: boolean;
}

const SRC_DIR = fileURLToPath(new URL("../src/", import.meta.url));
const ENTRY_FILES: ReadonlySet<string> = new Set([
  "index.ts",
  "adapter/index.ts",
  "primitives/index.ts",
  "openapi/index.ts",
  "postgrest/index.ts",
  "testing/index.ts",
  "graphql/index.ts",
]);
const TOP_LEVEL_MODULES: Readonly<Record<string, ModuleName>> = {
  "errors.ts": "errors",
  "version.ts": "version",
};

const ALLOWED: Readonly<Record<ModuleName, readonly ModuleName[]>> = {
  testing: ["model", "adapter", "internal", "errors", "primitives"],
  model: ["errors"],
  errors: [],
  version: [],
  primitives: ["model"],
  internal: ["errors", "model", "primitives"],
  rules: ["model", "internal", "primitives"],
  operations: ["model", "errors"],
  adapter: ["model"],
  query: ["model", "errors", "internal", "adapter", "primitives"],
  i18n: ["model"],
  transport: ["errors", "internal", "primitives"],
  config: [
    "model",
    "errors",
    "internal",
    "rules",
    "query",
    "operations",
    "adapter",
    "i18n",
    "primitives",
  ],
  forms: ["model", "internal", "rules", "primitives"],
  admin: [
    "model",
    "errors",
    "internal",
    "query",
    "forms",
    "config",
    "adapter",
    "rules",
    "primitives",
  ],
  postgrest: ["model", "errors", "internal", "config", "adapter", "transport", "primitives"],
  graphql: ["model", "errors", "internal", "config", "adapter", "transport", "primitives"],
  openapi: [
    "model",
    "errors",
    "internal",
    "query",
    "operations",
    "config",
    "adapter",
    "transport",
    "primitives",
  ],
};

const TYPE_ONLY: Readonly<Partial<Record<ModuleName, readonly ModuleName[]>>> = {
  model: ["errors"],
  admin: ["config"],
  graphql: ["config"],
  openapi: ["config"],
  postgrest: ["config"],
};

function isModuleName(name: string): name is ModuleName {
  return Object.hasOwn(ALLOWED, name);
}

function moduleOf(file: string): ModuleName {
  const [first = ""] = file.split("/");
  const name = TOP_LEVEL_MODULES[first] ?? first;
  if (!isModuleName(name)) throw new Error(`${file} belongs to no known module`);
  return name;
}

function sourceFiles(srcDir: string): string[] {
  return readdirSync(srcDir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts"))
    .map((file) => file.split("\\").join("/"))
    .toSorted();
}

function isTypeOnlyImport(statement: ts.ImportDeclaration): boolean {
  const clause = statement.importClause;
  if (clause === undefined) return false;
  if (clause.isTypeOnly) return true;
  const bindings = clause.namedBindings;
  return (
    clause.name === undefined &&
    bindings !== undefined &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly)
  );
}

function isTypeOnlyExport(statement: ts.ExportDeclaration): boolean {
  if (statement.isTypeOnly) return true;
  const clause = statement.exportClause;
  return (
    clause !== undefined &&
    ts.isNamedExports(clause) &&
    clause.elements.length > 0 &&
    clause.elements.every((element) => element.isTypeOnly)
  );
}

function edgeOf(file: string, statement: ts.Statement): ImportEdge | undefined {
  const isImport = ts.isImportDeclaration(statement);
  if (!isImport && !ts.isExportDeclaration(statement)) return undefined;
  const specifier = statement.moduleSpecifier;
  if (specifier === undefined || !ts.isStringLiteral(specifier)) return undefined;
  if (!specifier.text.startsWith(".")) return undefined;
  const target = posix.join(posix.dirname(file), specifier.text).replace(/\.js$/, ".ts");
  const typeOnly = isImport ? isTypeOnlyImport(statement) : isTypeOnlyExport(statement);
  return { target, typeOnly, reexport: !isImport };
}

function importGraph(srcDir: string): Map<string, readonly ImportEdge[]> {
  const graph = new Map<string, readonly ImportEdge[]>();
  for (const file of sourceFiles(srcDir)) {
    const text = readFileSync(posix.join(srcDir, file), "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const edges = source.statements.flatMap((statement) => edgeOf(file, statement) ?? []);
    graph.set(file, edges);
  }
  return graph;
}

interface ModuleEdge {
  readonly file: string;
  readonly target: string;
  readonly from: ModuleName;
  readonly to: ModuleName;
  readonly typeOnly: boolean;
}

function crossModuleEdges(graph: ReadonlyMap<string, readonly ImportEdge[]>): ModuleEdge[] {
  return [...graph]
    .filter(([file]) => !ENTRY_FILES.has(file))
    .flatMap(([file, edges]) =>
      edges.map((edge) => ({
        file,
        target: edge.target,
        from: moduleOf(file),
        to: moduleOf(edge.target),
        typeOnly: edge.typeOnly,
      })),
    )
    .filter((edge) => edge.from !== edge.to);
}

function describeEdge(edge: ModuleEdge): string {
  return `${edge.file} -> ${edge.target}`;
}

function findCycles<Node>(next: ReadonlyMap<Node, ReadonlySet<Node>>): string[] {
  const cycles: string[] = [];
  const done = new Set<Node>();
  function visit(node: Node, path: readonly Node[]): void {
    const start = path.indexOf(node);
    if (start !== -1) {
      cycles.push([...path.slice(start), node].join(" -> "));
      return;
    }
    if (done.has(node)) return;
    for (const target of next.get(node) ?? []) visit(target, [...path, node]);
    done.add(node);
  }
  for (const node of next.keys()) visit(node, []);
  return cycles;
}

function moduleCycles(edges: readonly ModuleEdge[]): string[] {
  const next = new Map<ModuleName, Set<ModuleName>>();
  for (const edge of edges) next.set(edge.from, (next.get(edge.from) ?? new Set()).add(edge.to));
  return findCycles(next);
}

function fileCycles(graph: ReadonlyMap<string, readonly ImportEdge[]>): string[] {
  const next = new Map(
    [...graph].map(([file, edges]) => [file, new Set(edges.map((edge) => edge.target))]),
  );
  return findCycles(next);
}

describe("module boundaries", () => {
  const graph = importGraph(SRC_DIR);
  const edges = crossModuleEdges(graph);

  it("should_keep_internal_helpers_private_when_feature_modules_export_symbols", () => {
    const forwarded = [...graph].flatMap(([file, imports]) =>
      imports
        .filter((edge) => edge.reexport && edge.target.startsWith("internal/"))
        .map((edge) => `${file} -> ${edge.target}`),
    );
    expect(forwarded).toEqual([]);
  });

  it("should_import_only_allowed_modules_when_scanning_src", () => {
    const forbidden = edges.filter((edge) => !ALLOWED[edge.from].includes(edge.to));

    expect(forbidden.map(describeEdge)).toEqual([]);
  });

  it("should_have_no_cycles_between_modules_when_scanning_src", () => {
    const cycles = moduleCycles(edges);

    expect(cycles).toEqual([]);
  });

  it("should_have_no_cycles_between_files_when_scanning_src", () => {
    const cycles = fileCycles(graph);

    expect(cycles).toEqual([]);
  });

  it("should_not_import_entry_files_when_module_is_internal", () => {
    const entryImports = [...graph]
      .filter(([file]) => !ENTRY_FILES.has(file))
      .flatMap(([file, fileEdges]) =>
        fileEdges
          .filter((edge) => ENTRY_FILES.has(edge.target))
          .map((edge) => `${file} -> ${edge.target}`),
      );

    expect(entryImports).toEqual([]);
  });

  it("should_import_only_types_when_edge_is_type_only", () => {
    const valueImports = edges.filter(
      (edge) => !edge.typeOnly && (TYPE_ONLY[edge.from] ?? []).includes(edge.to),
    );

    expect(valueImports.map(describeEdge)).toEqual([]);
  });

  it("should_resolve_every_import_when_scanning_src", () => {
    const missing = [...graph.values()]
      .flat()
      .map((edge) => edge.target)
      .filter((target) => !graph.has(target));

    expect(missing).toEqual([]);
  });
});
