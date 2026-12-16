import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { generateCode, loadFile } from "magicast";
import { exists } from "../project/detect.js";
import { addMockValues, addScript, formatted, MOCK_VALUES } from "../generation/orval.js";

interface Migration {
  readonly file: string;
  readonly description: string;
  readonly apply: (text: string, directory: string) => Promise<string> | string;
}

const ORVAL_TRANSFORMER = "scripts/binary-responses.ts";

const WORKER_START = /worker\.start\(\{(?![^}]*serviceWorker)/;

const MIGRATIONS: readonly Migration[] = [
  {
    file: "README.md",
    description: "removed the unreplaced template placeholder",
    apply: (text) => text.replace(/\n*(?:\*\*|__)ADMIGO_[A-Z_]+(?:\*\*|__)\n*/g, "\n\n"),
  },
  {
    file: "src/app/main.tsx",
    description: "reuses the React root when hot reload runs main.tsx again",
    apply: (text) => {
      const render =
        /\nconst root = document\.getElementById\("root"\);\nif \((?:!root|root === null)\) (throw new Error\([^)]*\);)\n\ncreateRoot\(root\)\.render\(/;
      const match = render.exec(text);
      if (!match || text.includes("import.meta.hot")) return text;
      return text
        .replace(
          'import { createRoot } from "react-dom/client";',
          'import { createRoot } from "react-dom/client";\nimport type { Root } from "react-dom/client";',
        )
        .replace(
          render,
          `\nconst container = document.getElementById("root");\nif (!container) ${match[1]}\n\nconst root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);\nif (import.meta.hot) import.meta.hot.data.root = root;\n\nroot.render(`,
        );
    },
  },
  {
    file: "orval.config.ts",
    description: "types non-JSON responses as binary so mocks build",
    apply: async (text, directory) => {
      if (text.includes("binary-responses")) return text;
      const module = await loadFile(join(directory, "orval.config.ts"));
      const config =
        module.exports.default.$type === "function-call"
          ? module.exports.default.$args[0]
          : module.exports.default;
      let changed = false;
      for (const key of ["admigoTypes", "admigoZod"]) {
        const project = config?.[key];
        if (project && typeof project.input === "string") {
          project.input = {
            target: project.input,
            override: { transformer: `./${ORVAL_TRANSFORMER}` },
          };
          changed = true;
        }
      }
      if (!changed) return text;
      await addScript(directory, ORVAL_TRANSFORMER);
      return generateCode(module.$ast).code;
    },
  },
  {
    file: "src/app/mocks.ts",
    description: "registers the mock worker under the app's base path",
    apply: (text) =>
      text.replace(
        WORKER_START,
        "worker.start({ serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },",
      ),
  },
  {
    file: "orval.config.ts",
    description: "keeps mocked numbers small and fakes strings by field name",
    apply: async (text, directory) => {
      const module = await loadFile(join(directory, "orval.config.ts"));
      if (!addMockValues(module)) return text;
      await addScript(directory, MOCK_VALUES);
      return generateCode(module.$ast).code;
    },
  },
];

export async function migrateApp(directory: string): Promise<string[]> {
  const applied: string[] = [];
  for (const migration of MIGRATIONS) {
    const path = join(directory, migration.file);
    if (!(await exists(path))) continue;
    const before = await readFile(path, "utf8");
    const after = await migration.apply(before, directory);
    if (after === before) continue;
    await writeFile(path, await formatted(path, after));
    applied.push(`${migration.file}: ${migration.description}`);
  }
  return applied;
}
