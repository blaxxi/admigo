import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { checkBeta } from "./check-beta.mjs";
import { undeclaredImports } from "./check-imports.mjs";

const cwd = process.cwd();
const directory = mkdtempSync(join(tmpdir(), "admigo-packages-"));
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", ...options });
  if (result.status !== 0) throw new Error(`${command} failed`);
};

try {
  const undeclared = undeclaredImports(cwd).map(
    ({ name, file, specifier }) => `${name}: ${file} imports undeclared ${specifier}`,
  );
  if (undeclared.length) throw new Error(undeclared.join("\n"));
  const libraries = new Set();
  for (const { path, manifest } of checkBeta(cwd)) {
    process.stdout.write(`Checking ${manifest.name}\n`);
    if (manifest.exports || manifest.types || manifest.main || !manifest.bin)
      libraries.add(`${manifest.name.replace("@", "").replace("/", "-")}-${manifest.version}.tgz`);
    run("publint", [path, "--strict"]);
    run("npm", ["pack", "--ignore-scripts", "--pack-destination", directory], {
      cwd: join(cwd, path),
    });
  }
  for (const file of readdirSync(directory)) {
    if (!libraries.has(file)) continue;
    run("attw", [
      join(directory, file),
      "--profile",
      "esm-only",
      "--exclude-entrypoints",
      "./styles.css",
      "./styles.scoped.css",
      "./theme.css",
    ]);
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
