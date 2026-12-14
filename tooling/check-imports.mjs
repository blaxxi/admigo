import { globSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { publicPackages } from "./check-beta.mjs";

const internal = /^(@admigo\/[^/]+|create-admigo)(\/|$)/;
const code = /\.(m|c)?js$|\.d\.(m|c)?ts$/;

function publishedFiles(cwd, path, manifest) {
  return (manifest.files ?? []).flatMap((entry) => {
    const stats = statSync(join(cwd, path, entry), { throwIfNoEntry: false });
    if (stats === undefined) return [];
    return stats.isDirectory()
      ? globSync(`${entry}/**/*`, { cwd: join(cwd, path) }).filter((file) => code.test(file))
      : code.test(entry)
        ? [entry]
        : [];
  });
}

export function undeclaredImports(cwd) {
  return publicPackages(cwd).flatMap(({ path, manifest }) => {
    const declared = new Set([
      manifest.name,
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
      ...Object.keys(manifest.optionalDependencies ?? {}),
    ]);
    return publishedFiles(cwd, path, manifest).flatMap((file) =>
      ts
        .preProcessFile(readFileSync(join(cwd, path, file), "utf8"), true, true)
        .importedFiles.map(({ fileName }) => fileName.match(internal))
        .filter((match) => match !== null && !declared.has(match[1]))
        .map((match) => ({
          name: manifest.name,
          file: `${path}/${file}`,
          specifier: match.input,
        })),
    );
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = undeclaredImports(process.cwd());
  for (const { name, file, specifier } of problems)
    process.stderr.write(`${name}: ${file} imports undeclared ${specifier}\n`);
  if (problems.length) process.exit(1);
  process.stdout.write("Every published import of an Admigo package is declared.\n");
}
