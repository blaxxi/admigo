import { dirname, join } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import type { FileWriter } from "./changes.js";
import { builders, generateCode, loadFile } from "magicast";
import type { ProxifiedModule } from "magicast";
import { format } from "prettier";
import { formattingFor } from "../internal/files.js";
import { exists } from "../project/detect.js";
import { readTemplate } from "./runtime.js";

const TRANSFORMER = "scripts/binary-responses.ts";
export const MOCK_VALUES = "scripts/mock-values.ts";
const MOCK_IMPORT = { from: "./scripts/mock-values", imported: "mockValues" };

export async function formatted(path: string, text: string): Promise<string> {
  const options = await formattingFor(path);
  return format(text, { ...options, plugins: [], filepath: path });
}

export async function addScript(
  directory: string,
  name: string,
  writer?: FileWriter,
): Promise<void> {
  const script = join(directory, name);
  if (await exists(script)) return;
  const text = await formatted(script, await readTemplate(name));
  if (writer) await writer(script, text);
  else {
    await mkdir(dirname(script), { recursive: true });
    await writeFile(script, text, { flag: "wx" });
  }
}

function configOf(module: ProxifiedModule) {
  return module.exports.default.$type === "function-call"
    ? module.exports.default.$args[0]
    : module.exports.default;
}

export function addMockValues(module: ProxifiedModule): boolean {
  const output = configOf(module)?.admigoTypes?.output;
  if (output?.$type !== "object" || module.imports.mockValues !== undefined) return false;
  output.override ??= {};
  const { mock } = output.override;
  if (mock !== undefined && mock.$type !== "object") return false;
  const own = mock === undefined ? "" : generateCode(mock).code.trim().slice(1, -1);
  output.override.mock = builders.raw(`{ ...mockValues, ${own} }`);
  module.imports.$append(MOCK_IMPORT);
  return true;
}

export async function extendOrval(directory: string, writer?: FileWriter): Promise<void> {
  const path = join(directory, "orval.config.ts");
  await addScript(directory, TRANSFORMER, writer);
  if (!(await exists(path))) {
    await addScript(directory, MOCK_VALUES, writer);
    const text = await formatted(path, await readTemplate("orval.config.ts"));
    if (writer) await writer(path, text);
    else await writeFile(path, text, { flag: "wx" });
    return;
  }
  const module = await loadFile(path);
  const config = configOf(module);
  if (config.$type !== "object")
    throw new Error(
      "Orval config must export an object or defineConfig(object); existing config was kept",
    );
  const input = {
    target: "./openapi.json",
    override: { transformer: `./${TRANSFORMER}` },
  };
  config.admigoTypes ??= {
    input,
    output: {
      target: "./src/shared/api/admin.ts",
      schemas: "./src/shared/api/models",
      client: "fetch",
      mode: "split",
      mock: true,
      override: { header: false, mock: { useExamples: true } },
    },
  };
  if (addMockValues(module)) await addScript(directory, MOCK_VALUES, writer);
  config.admigoZod ??= {
    input,
    output: { target: "./src/shared/api/schemas.ts", client: "zod", override: { header: false } },
  };
  const text = await formatted(path, generateCode(module.$ast).code);
  if (writer) await writer(path, text);
  else await writeFile(path, text);
}
