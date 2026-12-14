import { readFileSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
import process from "node:process";

const sources = [
  "llms.txt",
  "packages/cli/skills/admigo/SKILL.md",
  "packages/cli/skills/admigo/references/install.md",
  "packages/cli/skills/admigo/references/backends.md",
  "packages/cli/skills/admigo-customize/SKILL.md",
  "packages/cli/skills/admigo-customize/references/theme.md",
  "packages/cli/skills/admigo-customize/references/views.md",
  "packages/cli/skills/admigo-customize/references/fields.md",
  "packages/cli/skills/admigo-customize/references/blocks.md",
  "packages/cli/skills/admigo-customize/references/copy.md",
  "packages/mcp/README.md",
];
const output =
  sources
    .map((path) => {
      const text = readFileSync(path, "utf8").trim();
      const linked = text.replace(
        /\]\((?![a-z]+:|#)([^)]+)\)/gi,
        (_, target) =>
          `](https://github.com/blaxxi/admigo/blob/main/${posix.normalize(posix.join(posix.dirname(path), target))})`,
      );
      return `Source: ${path}\n\n${linked}`;
    })
    .join("\n\n---\n\n") + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync("llms-full.txt", "utf8") !== output) {
    process.stderr.write("llms-full.txt is stale; run node tooling/llms-full.mjs\n");
    process.exitCode = 1;
  }
} else writeFileSync("llms-full.txt", output);
