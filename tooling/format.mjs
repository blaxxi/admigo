import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";

function gitPath(name) {
  const result = spawnSync("git", ["rev-parse", "--git-path", name], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

const ignoreFiles = [".gitignore", gitPath("info/exclude"), ".prettierignore"].filter(
  (file) => file !== undefined && existsSync(file),
);

const result = spawnSync(
  "prettier",
  [...ignoreFiles.flatMap((file) => ["--ignore-path", file]), ...process.argv.slice(2), "."],
  { stdio: "inherit", shell: process.platform === "win32" },
);

process.exit(result.status ?? 1);
