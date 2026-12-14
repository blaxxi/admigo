import ts from "typescript";
import { glob, readFile, writeFile } from "node:fs/promises";

const printer = ts.createPrinter({ removeComments: true });
for await (const path of glob("src/shared/api/**/*.ts")) {
  const source = ts.createSourceFile(
    path,
    await readFile(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  await writeFile(path, printer.printFile(source));
}
