import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "tsdown";
import ts from "typescript";
import { expect, it } from "vitest";

function specifier(declaration: ts.ImportDeclaration) {
  return (declaration.moduleSpecifier as ts.StringLiteral).text;
}

function normalizeDeclarations(text: string) {
  const source = ts.createSourceFile("operations.d.ts", text, ts.ScriptTarget.Latest, true);
  const transformed = ts.transform(source, [
    (context) => {
      const visit: ts.Visitor = (node) => {
        const current = ts.visitEachChild(node, visit, context);
        if (ts.isTypeLiteralNode(current) && current.members.every(ts.isPropertySignature)) {
          return ts.factory.updateTypeLiteralNode(
            current,
            ts.factory.createNodeArray(
              [...current.members].sort((a, b) =>
                a.name.getText(source).localeCompare(b.name.getText(source), "en"),
              ),
            ),
          );
        }
        return current;
      };
      return (node) => {
        const file = ts.visitNode(node, visit) as ts.SourceFile;
        const imports = file.statements.filter(ts.isImportDeclaration);
        return ts.factory.updateSourceFile(file, [
          ...imports.sort((a, b) => specifier(a).localeCompare(specifier(b), "en")),
          ...file.statements.filter((statement) => !ts.isImportDeclaration(statement)),
        ]);
      };
    },
  ]);
  try {
    return ts
      .createPrinter({ newLine: ts.NewLineKind.LineFeed, removeComments: true })
      .printFile(transformed.transformed[0]!);
  } finally {
    transformed.dispose();
  }
}

it("should_match_operations_report_when_public_declarations_are_built", async () => {
  const outDir = await mkdtemp(join(tmpdir(), "admigo-operations-api-"));
  try {
    await build({
      config: false,
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      entry: { operations: "src/operations.ts" },
      outDir,
      format: "esm",
      platform: "node",
      dts: { emitDtsOnly: true },
      logLevel: "silent",
    });
    await expect(
      normalizeDeclarations(await readFile(join(outDir, "operations.d.mts"), "utf8")),
    ).toMatchFileSnapshot("../api/operations.d.ts");
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}, 60000);
