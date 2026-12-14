import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const DIRECTORY = fileURLToPath(new URL(".", import.meta.url));
const HEADER = `
import { createRestAdapter, type RestAdapterOptions } from "../../src/openapi/index.js";
import type { ResolvedConfig } from "../../src/index.js";
declare const config: ResolvedConfig<"products">;
`;
const CASES = [
  ["unknown_resource", "createRestAdapter(config, { resources: { prodcuts: {} } });", ["prodcuts"]],
  [
    "explicit_resource_type",
    'const options: RestAdapterOptions<"products"> = { resources: { prodcuts: {} } };',
    ["prodcuts"],
  ],
  [
    "legacy_query_hook",
    "createRestAdapter(config, { resources: { products: { query: () => ({}) } } });",
    ["query"],
  ],
  [
    "known_resource",
    'createRestAdapter(config, { resources: { products: { listParams: () => ({}), list: () => ({ items: [] }), filterOps: ["eq"], search: true } } });',
    [],
  ],
] as const;

describe("resource option names", () => {
  const snippets = new Map(
    CASES.map(([name, source]) => [`${DIRECTORY}snippet-${name}.ts`, HEADER + source]),
  );
  let program: ts.Program | undefined;

  function programOf(): ts.Program {
    if (program !== undefined) return program;
    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2024,
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
    };
    const host = ts.createCompilerHost(options);
    const readFile = host.readFile.bind(host);
    const fileExists = host.fileExists.bind(host);
    const getSourceFile = host.getSourceFile.bind(host);
    host.readFile = (file) => snippets.get(file) ?? readFile(file);
    host.fileExists = (file) => snippets.has(file) || fileExists(file);
    host.getSourceFile = (file, language) => {
      const text = snippets.get(file);
      return text === undefined
        ? getSourceFile(file, language)
        : ts.createSourceFile(file, text, language);
    };
    program = ts.createProgram([...snippets.keys()], options, host);
    return program;
  }

  it.each(CASES)(
    "should_check_resource_names_when_options_use_%s",
    (name, _snippet, flagged) => {
      const compiled = programOf();
      const source = compiled.getSourceFile(`${DIRECTORY}snippet-${name}.ts`);
      if (source === undefined) throw new Error("Missing compiled snippet");
      expect(
        compiled
          .getSemanticDiagnostics(source)
          .map((diagnostic) =>
            source.text.slice(
              diagnostic.start ?? 0,
              (diagnostic.start ?? 0) + (diagnostic.length ?? 0),
            ),
          ),
      ).toEqual(flagged);
    },
    60_000,
  );
});
